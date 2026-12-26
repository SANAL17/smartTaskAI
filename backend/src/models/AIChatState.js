const mongoose = require("mongoose");

const aiChatStateSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    pendingDelete: {
      taskId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null,
      },
      taskTitle: {
        type: String,
        default: null,
      },
      expiresAt: {
        type: Date,
        default: null,
      },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("AIChatState", aiChatStateSchema);