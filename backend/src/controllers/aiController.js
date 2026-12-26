const { default: Groq } = require("groq-sdk");
const tools = require("./aiTools");
const mongoose = require("mongoose");
const AIChatState = require("../models/AIChatState");
const {
  createTask,
  getTasks,
  updateTask,
  deleteTask,
} = require("./aiTaskActions");

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});
const Task = require("../models/Task");

const generateTask = async (req, res) => {
  try {
    const prompt =
      typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";

    if (!prompt) {
      return res.status(400).json({
        message: "Please provide a task description",
      });
    }

    const response = await groq.chat.completions.create({
      model: "openai/gpt-oss-120b",
      messages: [
        {
          role: "system",
          content:
            "Generate a task from the user's request. If no due date is specified, use an empty string. Return a concise title and description, a priority, and useful subtasks.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "generated_task",
          strict: true,
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              description: { type: "string" },
              priority: {
                type: "string",
                enum: ["Low", "Medium", "High"],
              },
              dueDate: {
                type: "string",
                description: "Date in YYYY-MM-DD format, or empty string.",
              },
              subtasks: {
                type: "array",
                items: { type: "string" },
              },
            },
            required: [
              "title",
              "description",
              "priority",
              "dueDate",
              "subtasks",
            ],
            additionalProperties: false,
          },
        },
      },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("AI returned an empty task response.");
    }

    const result = JSON.parse(content);

    return res.status(200).json({
      message: "AI task generated successfully",
      result,
    });
  } catch (error) {
    console.error("Groq AI Task Generation Error:", error);

    return res.status(500).json({
      message: "Failed to generate AI task",
      error: error.message,
    });
  }
};

const chatWithAI = async (req, res) => {
  try {
    const { prompt, history = [] } = req.body;

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({
        message: "Please enter a message",
      });
    }

    // Initialize Groq
    // const { default: Groq } = await import("groq-sdk");

    // const groq = new Groq({
    //     apiKey: process.env.GROQ_API_KEY,
    // });

    // Convert frontend history into Groq message format
    const conversationHistory = Array.isArray(history)
      ? history.slice(-20).map((item) => ({
          role: item.role === "model" ? "assistant" : "user",
          content: item.text,
        }))
      : [];

    const completion = await groq.chat.completions.create({
      model: "openai/gpt-oss-120b",

      messages: [
        {
          role: "system",
          content: `
                        You are SmartTask AI, a helpful productivity assistant.

                        Help users with:
                        - Task management
                        - Productivity tips
                        - Time management
                        - Planning daily activities
                        - Organizing tasks

                        Keep responses clear, friendly and helpful.
                    `,
        },
        ...conversationHistory,
        {
          role: "user",
          content: prompt.trim(),
        },
      ],
    });

    const result =
      completion.choices[0]?.message?.content ||
      "Sorry, I couldn't generate a response.";

    return res.status(200).json({
      message: "AI response generated successfully",
      result,
    });
  } catch (error) {
    console.error("Groq AI Chat Error:", error);

    return res.status(error.status || 500).json({
      message: "Failed to generate AI response",
      error: error.message,
    });
  }
};

const generateAIResponse = async (req, res) => {
  try {
    const { prompt, history = [] } = req.body;

    if (!prompt?.trim()) {
      return res.status(400).json({
        message: "Please enter a message",
      });
    }

    const userId = req.user.id;

    // Load pending deletion for this authenticated user
    let chatState = await AIChatState.findOne({ user: userId });

    // Clear expired confirmation
    if (
      chatState?.pendingDelete?.taskId &&
      (
        !chatState.pendingDelete.expiresAt ||
        chatState.pendingDelete.expiresAt < new Date()
      )
    ) {
      chatState.pendingDelete = {
        taskId: null,
        taskTitle: null,
        expiresAt: null,
      };

      await chatState.save();
    }

    // Remember whether a deletion was pending BEFORE this message.
    // This prevents deletion during the initial request.
    const hadPendingDelete = Boolean(
      chatState?.pendingDelete?.taskId
    );

    const pendingDelete = hadPendingDelete
      ? {
          taskId: chatState.pendingDelete.taskId.toString(),
          taskTitle: chatState.pendingDelete.taskTitle,
        }
      : null;

    const messages = [
      {
        role: "system",
        content: `
          You are SmartTask AI, an intelligent task management assistant.

          You can:
          - Create tasks
          - View tasks
          - Update tasks
          - Delete tasks with user confirmation

          IMPORTANT RULES:

          1. Use available tools for task operations.
          2. Never claim an operation succeeded without a successful tool result.
          3. Never invent task IDs.
          4. When a task is identified by title, call get_tasks first.
          5. When the user requests deletion:
             - Identify the correct task using get_tasks.
             - Call request_delete_confirmation with its actual task ID.
             - Ask the user to confirm deletion.
             - Never delete during the initial deletion request.
          6. When a pending deletion exists:
             - Call confirm_delete_task only if the user's latest message clearly confirms it.
             - Call cancel_delete_task if the user clearly declines.
             - If the response is ambiguous, ask for clarification.
             - Do not treat unrelated messages as confirmation.
          7. Never delete a different task from the one awaiting confirmation.
          8. Keep responses friendly and concise.

          CURRENT PENDING DELETION:
          ${
            pendingDelete
              ? `Task: "${pendingDelete.taskTitle}"
                 Task ID: ${pendingDelete.taskId}`
              : "There is no pending deletion."
          }
        `,
      },

      ...(Array.isArray(history)
        ? history.slice(-10).flatMap((item) => {
            const role =
              item.role === "model" || item.role === "assistant"
                ? "assistant"
                : item.role === "user"
                  ? "user"
                  : null;

            return role && typeof item.text === "string"
              ? [{ role, content: item.text }]
              : [];
          })
        : []),

      {
        role: "user",
        content: prompt.trim(),
      },
    ];

    let finalResult =
      "I couldn't complete that request. Please try again.";

    // Allow multiple tool-calling rounds
    for (let i = 0; i < 5; i++) {
      const response = await groq.chat.completions.create({
        model: "openai/gpt-oss-120b",
        messages,
        tools,
        tool_choice: "auto",
      });

      const assistantMessage = response.choices[0].message;

      // AI has finished responding
      if (!assistantMessage.tool_calls?.length) {
        finalResult =
          assistantMessage.content || finalResult;
        break;
      }

      messages.push(assistantMessage);

      for (const toolCall of assistantMessage.tool_calls) {
        const functionName = toolCall.function.name;

        let args = {};

        try {
          args = JSON.parse(
            toolCall.function.arguments || "{}"
          );
        } catch {
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            name: functionName,
            content: JSON.stringify({
              success: false,
              message: "Invalid tool arguments.",
            }),
          });

          continue;
        }

        let result;

        try {
          switch (functionName) {
            case "create_task":
              result = await createTask(args, userId);
              break;

            case "get_tasks":
              result = await getTasks(args, userId);
              break;

            case "update_task":
              result = await updateTask(args, userId);
              break;

            // STEP 1: Request deletion confirmation
            case "request_delete_confirmation": {
              if (!mongoose.isValidObjectId(args.taskId)) {
                result = {
                  success: false,
                  message: "Invalid task ID.",
                };
                break;
              }

              // Verify that this task belongs to this user
              const task = await Task.findOne({
                _id: args.taskId,
                user: userId,
              });

              if (!task) {
                result = {
                  success: false,
                  message: "Task not found.",
                };
                break;
              }

              if (!chatState) {
                chatState = new AIChatState({
                  user: userId,
                });
              }

              // Save the exact task awaiting confirmation
              chatState.pendingDelete = {
                taskId: task._id,
                taskTitle: task.title,
                expiresAt: new Date(
                  Date.now() + 5 * 60 * 1000
                ),
              };

              await chatState.save();

              result = {
                success: true,
                message: `Confirmation required to delete "${task.title}". Ask the user to confirm.`,
              };

              break;
            }

            // STEP 2: Confirm and delete
            case "confirm_delete_task": {
              // A pending deletion must have existed before this message
              if (!hadPendingDelete || !chatState?.pendingDelete?.taskId) {
                result = {
                  success: false,
                  message: "There is no deletion awaiting confirmation.",
                };
                break;
              }

              const savedTask = chatState.pendingDelete;

              if (
                !savedTask.expiresAt ||
                savedTask.expiresAt < new Date()
              ) {
                chatState.pendingDelete = {
                  taskId: null,
                  taskTitle: null,
                  expiresAt: null,
                };

                await chatState.save();

                result = {
                  success: false,
                  message: "Confirmation expired. Please request deletion again.",
                };

                break;
              }

              // Call the separate deletion function
              result = await deleteTask(
                savedTask.taskId.toString(),
                userId
              );

              // Clear pending action only after successful deletion
              if (result.success) {
                chatState.pendingDelete = {
                  taskId: null,
                  taskTitle: null,
                  expiresAt: null,
                };

                await chatState.save();
              }

              break;
            }

            // STEP 3: Cancel deletion
            case "cancel_delete_task": {
              if (!hadPendingDelete || !chatState?.pendingDelete?.taskId) {
                result = {
                  success: false,
                  message: "There is no pending deletion to cancel.",
                };
                break;
              }

              chatState.pendingDelete = {
                taskId: null,
                taskTitle: null,
                expiresAt: null,
              };

              await chatState.save();

              result = {
                success: true,
                message: "The deletion request has been cancelled.",
              };

              break;
            }

            default:
              result = {
                success: false,
                message: "Unknown operation.",
              };
          }
        } catch (toolError) {
          console.error(
            `AI Tool Error (${functionName}):`,
            toolError
          );

          result = {
            success: false,
            message: "The operation could not be completed.",
          };
        }

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          name: functionName,
          content: JSON.stringify(result),
        });
      }
    }

    return res.status(200).json({
      message: "AI response generated successfully",
      result: finalResult,
    });

  } catch (error) {
    console.error("SmartTask AI Error:", error);

    return res.status(500).json({
      message: "Failed to process AI request",
      error: error.message,
    });
  }
};

module.exports = { generateTask, chatWithAI, generateAIResponse };
