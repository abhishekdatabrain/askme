const express = require("express");
const router = express.Router();
const { protect, authorize } = require("../../middlewares/authMiddleware");
const {
  initiateDigiLocker,
  handleDigiLockerCallback,
  getDigiLockerStatus,
} = require("../../creator/controllers/digilockerController");

router.post("/initiate", protect, authorize("creator"), initiateDigiLocker);
router.get("/callback", handleDigiLockerCallback);
router.get("/status", protect, authorize("creator"), getDigiLockerStatus);

module.exports = router;
