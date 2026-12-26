const mongoose = require("mongoose");
const Task = require("../models/Task");

const createTask = async (args, userId) => {
  const { title, description, priority, dueDate } = args;

  if (!title?.trim()) {
    throw new Error("Task title is required");
  }

  const task = await Task.create({
    title: title.trim(),
    description: description || "",
    priority,
    dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`) : null,
    user: userId,
  });

  return {
    success: true,
    message: "Task created successfully",
    task,
  };
};

const getTasks = async (args, userId) => {
  const filter = { user: userId };

  if (args.status && args.status !== "All") {
    filter.status = args.status;
  }

  const tasks = await Task.find(filter).sort({ createdAt: -1 });

  return {
    success: true,
    count: tasks.length,
    tasks,
  };
};

const updateTask = async (args, userId) => {
  const { taskId, ...updates } = args;

  if (!mongoose.isValidObjectId(taskId)) {
    throw new Error("Invalid task ID");
  }

  const allowedFields = [
    "title",
    "description",
    "priority",
    "status",
    "dueDate",
  ];

  const updateData = {};

  for (const field of allowedFields) {
    if (Object.hasOwn(updates, field)) {
      updateData[field] = updates[field];
    }
  }

  if (Object.keys(updateData).length === 0) {
    throw new Error("No valid fields provided");
  }

  if (updateData.dueDate) {
    updateData.dueDate = new Date(`${updateData.dueDate}T00:00:00.000Z`);
  }

  if (updateData.status === "Completed") {
    updateData.completedDate = new Date();
  }

  const task = await Task.findOneAndUpdate(
    { _id: taskId, user: userId },
    { $set: updateData },
    { new: true, runValidators: true },
  );

  if (!task) {
    throw new Error("Task not found");
  }

  return {
    success: true,
    message: "Task updated successfully",
    task,
  };
};

// Delete task
const deleteTask = async (taskId, userId) => {
  try {
    if (!mongoose.isValidObjectId(taskId)) {
      return {
        success: false,
        message: "Invalid task ID.",
      };
    }

    const deletedTask = await Task.findOneAndDelete({
      _id: taskId,
      user: userId,
    });

    if (!deletedTask) {
      return {
        success: false,
        message: "Task not found.",
      };
    }

    return {
      success: true,
      message: `Task "${deletedTask.title}" deleted successfully.`,
    };
  } catch (error) {
    console.error("Delete Task Error:", error);

    return {
      success: false,
      message: "Failed to delete task.",
    };
  }
};

module.exports = {
  createTask,
  getTasks,
  updateTask,
  deleteTask,
};
