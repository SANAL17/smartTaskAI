const tools = [
  {
    type: "function",
    function: {
      name: "create_task",
      description: "Create a new task for the authenticated user.",
      parameters: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Task title",
          },
          description: {
            type: "string",
            description: "Task description",
          },
          priority: {
            type: "string",
            enum: ["Low", "Medium", "High"],
          },
          dueDate: {
            type: "string",
            description:
              "Due date in YYYY-MM-DD format, or empty string if unspecified.",
          },
        },
        required: ["title", "description", "priority", "dueDate"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_tasks",
      description: "Retrieve the authenticated user's tasks.",
      parameters: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["Pending", "In Progress", "Completed", "All"],
          },
        },
        required: ["status"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_task",
      description: "Update an existing task using its MongoDB task ID.",
      parameters: {
        type: "object",
        properties: {
          taskId: { type: "string" },
          title: { type: "string" },
          description: { type: "string" },
          priority: {
            type: "string",
            enum: ["Low", "Medium", "High"],
          },
          status: {
            type: "string",
            enum: ["Pending", "In Progress", "Completed"],
          },
          dueDate: { type: "string" },
        },
        required: ["taskId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "request_delete_confirmation",
      description:
        "Prepare a deletion request after identifying the exact task. Never delete the task at this stage. Ask the user to confirm.",
      parameters: {
        type: "object",
        properties: {
          taskId: {
            type: "string",
            description: "The actual MongoDB ID returned by get_tasks",
          },
        },
        required: ["taskId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "confirm_delete_task",
      description:
        "Delete the task currently awaiting confirmation. Only call when the user's latest message clearly confirms the pending deletion.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cancel_delete_task",
      description:
        "Cancel the pending deletion when the user clearly declines or cancels it.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
];

module.exports = tools;
