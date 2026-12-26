
const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");


const {
    generateTask,
    generateAIResponse,
} = require("../controllers/aiController");

router.post("/generate-task", generateTask);

router.post("/chat", authMiddleware, generateAIResponse);

module.exports = router;
