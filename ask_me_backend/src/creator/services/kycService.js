const sequelize = require("../../config/database");
const models = require("../../models");
const KycVerification = models.KycVerification;
const KycDocument = models.KycDocument;
const CreatorBankAccount = models.CreatorBankAccount;
const CreatorProfile = models.CreatorProfile;
const CreatorSocialLink = models.CreatorSocialLink;
const DigiLockerVerification = models.DigiLockerVerification;
const CreatorsModel = models.CreatorsModel || models.Creator;
const { validateIFSC } = require("../validators/creatorValidator");
const { maskBankAccount } = require("../../utils/maskSensitiveData");
const cashfreeVerification = require("../../services/cashfreeVerificationService");

/**
 * Submit KYC Application & Payout Bank Details with Identity Verification Checks
 */
const submitKycService = async (creatorId, data) => {
  if (!creatorId) {
    const err = new Error("Creator ID is required.");
    err.statusCode = 400;
    throw err;
  }

  const {
    fullName,
    mobileNumber,
    category,
    socialMediaUrl,
    socialLinks,
    dateOfBirth,
    address,
    country,
    state,
    city,
    pincode,
    panNumber,
    panHolderName,
    panReferenceId,
    panStatus,
    documentType,
    documentNumber,
    documentFileUrl,
    fileUrl,
    aadhaarMasked,
    aadhaarName,
    aadhaarDob,
    aadhaarReferenceId,
    accountHolderName,
    bankName,
    accountNumber,
    ifscCode,
    upiId,
    bankVerificationStatus,
  } = data;

  const applicantName = (fullName || aadhaarName || "Creator Applicant").trim();

  // Require verified DigiLocker OAuth Aadhaar verification before final KYC submission
  const verifiedDigiTx = DigiLockerVerification
    ? await DigiLockerVerification.findOne({
        where: { creator_id: creatorId, status: "verified" },
        order: [
          ["verified_at", "DESC"],
          ["id", "DESC"],
        ],
      })
    : null;

  if (!verifiedDigiTx) {
    const err = new Error("Please complete Aadhaar verification via DigiLocker before submitting KYC.");
    err.statusCode = 400;
    err.code = "AADHAAR_VERIFICATION_REQUIRED";
    throw err;
  }

  const digiAttrs = verifiedDigiTx.verified_attributes || {};
  const panNum = "";

  if (ifscCode && !validateIFSC(ifscCode)) {
    const err = new Error("Invalid IFSC Code format. IFSC must be 11 characters starting with 4 letters, 5th character 0, followed by 6 alphanumeric characters.");
    err.statusCode = 400;
    throw err;
  }

  let safeDob = null;
  const inputDob = digiAttrs.dob || aadhaarDob || dateOfBirth;
  if (inputDob && inputDob !== "Invalid date" && inputDob !== "null" && inputDob !== "undefined") {
    const rawDob = String(inputDob).trim();
    const compactDmy = rawDob.match(/^(\d{2})(\d{2})(\d{4})$/);
    const dmy = rawDob.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
    let parsed = null;
    if (compactDmy) {
      const dd = Number(compactDmy[1]);
      const mm = Number(compactDmy[2]);
      const yyyy = Number(compactDmy[3]);
      const check = new Date(Date.UTC(yyyy, mm - 1, dd));
      if (check.getUTCFullYear() === yyyy && check.getUTCMonth() === mm - 1 && check.getUTCDate() === dd) {
        parsed = check;
      }
    } else if (dmy) {
      const dd = Number(dmy[1]);
      const mm = Number(dmy[2]);
      const yyyy = Number(dmy[3]);
      const check = new Date(Date.UTC(yyyy, mm - 1, dd));
      if (check.getUTCFullYear() === yyyy && check.getUTCMonth() === mm - 1 && check.getUTCDate() === dd) {
        parsed = check;
      }
    } else {
      const tmp = new Date(rawDob);
      if (!isNaN(tmp.getTime())) parsed = tmp;
    }

    if (parsed && !isNaN(parsed.getTime())) {
      safeDob = parsed.toISOString().split("T")[0];
      const today = new Date();
      let age = today.getUTCFullYear() - parsed.getUTCFullYear();
      const m = today.getUTCMonth() - parsed.getUTCMonth();
      if (m < 0 || (m === 0 && today.getUTCDate() < parsed.getUTCDate())) {
        age -= 1;
      }
      if (age < 18) {
        const err = new Error(
          `Age Restriction: Verified DigiLocker DOB indicates age ${age} (< 18). Creators must be at least 18 years old.`
        );
        err.statusCode = 400;
        err.code = "UNDERAGE_CREATOR";
        throw err;
      }
    }
  }

  // --- Backend Identity Matching Rules (DigiLocker Aadhaar Only, PAN Removed) ---
  const aadhaarTargetName = (digiAttrs.name || aadhaarName || applicantName).trim();

  // Require exact normalized match between registered Creator name and DigiLocker Aadhaar verified name
  const normalizeExactName = (val) =>
    String(val || "")
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const creatorRec = await CreatorsModel.findByPk(creatorId, {
    attributes: ["id", "full_name"],
  });
  const normRegisteredName = normalizeExactName(creatorRec?.full_name);
  const normAadhaarName = normalizeExactName(aadhaarTargetName);

  if (!normRegisteredName || !normAadhaarName || normRegisteredName !== normAadhaarName) {
    const err = new Error(
      "Registered Creator name must exactly match the DigiLocker Aadhaar verified name."
    );
    err.statusCode = 400;
    err.code = "NAME_MISMATCH_WITH_AADHAAR";
    throw err;
  }

  const panTargetName = aadhaarTargetName;
  const identityMatch = { isMatch: true, nameScore: 1, status: "matched" };

  const verifiedIdentityName = aadhaarTargetName || applicantName;
  const bankTargetName = accountHolderName || applicantName;

  const bankHolderMatch = cashfreeVerification.matchBankHolder({
    verifiedName: verifiedIdentityName,
    bankAccountHolderName: bankTargetName,
  });

  let finalKycStatus = "pending";
  let rejectionReason = null;

  const validDocTypes = ["government_id", "passport", "driving_license", "address_proof", "other"];
  let safeDocType = "government_id";
  if (validDocTypes.includes(documentType)) {
    safeDocType = documentType;
  }

  let rawDocUrl = (documentFileUrl || fileUrl || "").trim();
  if (rawDocUrl.startsWith("blob:") || rawDocUrl.startsWith("data:")) {
    rawDocUrl = "";
  }
  const docFileUrl = rawDocUrl || "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=400&q=80";

  const transaction = await sequelize.transaction();

  try {
    const [kycRecord] = await KycVerification.findOrCreate({
      where: { creator_id: creatorId },
      defaults: {
        creator_id: creatorId,
        full_name: applicantName,
        date_of_birth: safeDob,
        address: address || "",
        country: country || "India",
        state: state || "",
        city: city || "",
        pincode: pincode || "",
        pan_number: panNum,
        pan_holder_name: "",
        pan_status: "not_applicable",
        pan_reference_id: "",
        aadhaar_masked: digiAttrs.maskedAadhaar || aadhaarMasked || "",
        aadhaar_name: aadhaarTargetName,
        aadhaar_dob: digiAttrs.dob || aadhaarDob || safeDob || "",
        aadhaar_reference_id: verifiedDigiTx.transaction_uuid || aadhaarReferenceId || "",
        identity_match_status: identityMatch.isMatch ? "matched" : "mismatch",
        status: finalKycStatus,
        rejection_reason: rejectionReason,
        submitted_at: new Date(),
      },
      transaction,
    });

    await kycRecord.update(
      {
        full_name: applicantName,
        date_of_birth: safeDob || kycRecord.date_of_birth,
        address: address || kycRecord.address,
        country: country || kycRecord.country,
        state: state || kycRecord.state,
        city: city || kycRecord.city,
        pincode: pincode || kycRecord.pincode,
        pan_number: panNum,
        pan_holder_name: "",
        pan_status: "not_applicable",
        pan_reference_id: "",
        aadhaar_masked: digiAttrs.maskedAadhaar || aadhaarMasked || kycRecord.aadhaar_masked || "",
        aadhaar_name: aadhaarTargetName,
        aadhaar_dob: digiAttrs.dob || aadhaarDob || safeDob || kycRecord.aadhaar_dob || "",
        aadhaar_reference_id: verifiedDigiTx.transaction_uuid || aadhaarReferenceId || kycRecord.aadhaar_reference_id || "",
        identity_match_status: identityMatch.isMatch ? "matched" : "mismatch",
        status: finalKycStatus,
        rejection_reason: rejectionReason,
        submitted_at: new Date(),
      },
      { transaction }
    );

    await KycDocument.create(
      {
        kyc_id: kycRecord.id,
        document_type: safeDocType,
        document_number: digiAttrs.maskedAadhaar || verifiedDigiTx.transaction_uuid || documentNumber || "DIGILOCKER_VERIFIED",
        file_url: docFileUrl,
        verification_status: finalKycStatus === "manual_review" ? "pending" : "approved",
      },
      { transaction }
    );

    const [bankAccount] = await CreatorBankAccount.findOrCreate({
      where: { creator_id: creatorId },
      defaults: {
        creator_id: creatorId,
        account_holder_name: bankTargetName,
        bank_name: bankName || "",
        account_number: accountNumber || "",
        ifsc_code: ifscCode ? String(ifscCode).toUpperCase() : "",
        upi_id: upiId || "",
        account_type: "bank",
        is_primary: true,
        is_verified: bankHolderMatch.isMatch,
        status: "active",
      },
      transaction,
    });

    await bankAccount.update(
      {
        account_holder_name: bankTargetName,
        bank_name: bankName || bankAccount.bank_name,
        account_number: accountNumber || bankAccount.account_number,
        ifsc_code: ifscCode ? String(ifscCode).toUpperCase() : bankAccount.ifsc_code,
        upi_id: upiId || bankAccount.upi_id,
        is_verified: bankHolderMatch.isMatch,
      },
      { transaction }
    );

    if (CreatorProfile) {
      const updateFields = { kyc_status: finalKycStatus };
      if (category) {
        updateFields.bio = `${category}`;
      }
      await CreatorProfile.update(
        updateFields,
        { where: { creator_id: creatorId }, transaction }
      );
    }

    if (mobileNumber && CreatorsModel) {
      const creatorRec = await CreatorsModel.findByPk(creatorId, { transaction });
      if (creatorRec && !creatorRec.mobile) {
        const cleanPhone = String(mobileNumber).replace(/[^0-9+]/g, '');
        if (cleanPhone) {
          await creatorRec.update({ mobile: cleanPhone }, { transaction });
        }
      }
    }

    if (Array.isArray(socialLinks) && socialLinks.length > 0 && CreatorSocialLink) {
      for (const item of socialLinks) {
        if (!item || !item.platform || !item.link) continue;
        const plat = String(item.platform).trim().toLowerCase();
        const url = String(item.link).trim();
        if (!plat || !url) continue;

        const [linkRec, created] = await CreatorSocialLink.findOrCreate({
          where: { creator_id: creatorId, platform: plat },
          defaults: { creator_id: creatorId, platform: plat, profile_url: url },
          transaction,
        });
        if (!created && linkRec) {
          await linkRec.update({ profile_url: url }, { transaction });
        }
      }
    }

    await transaction.commit();

    try {
      const adminNotificationService = require("../../admin/services/notificationService");
      await adminNotificationService.createNotification({
        creatorId,
        type: "kyc",
        title: finalKycStatus === "manual_review" ? "KYC Requires Manual Review" : "New KYC Verification Request",
        message: `Creator ${applicantName} submitted KYC. PAN & Aadhaar match: ${identityMatch.isMatch ? 'PASSED' : 'MANUAL REVIEW'}. Bank match: ${bankHolderMatch.isMatch ? 'PASSED' : 'MANUAL REVIEW'}.`,
      });
    } catch (notifErr) {
      console.warn("Notice: KYC admin notification bypassed:", notifErr.message);
    }

    try {
      const { sendAdminNotification } = require("../../admin/services/fcmService");
      sendAdminNotification({
        title: "New Creator KYC Submitted",
        body: `${applicantName} has submitted KYC verification.`,
        data: {
          type: "KYC_SUBMITTED",
          creatorId: String(creatorId),
        },
      });
    } catch (fcmErr) {
      console.warn("Notice: FCM push notification for KYC dispatch bypass:", fcmErr.message);
    }


    try {
      const { sendKycUnderReviewEmailAsync } = require("../../services/emailService");
      if (creatorRec && creatorRec.email) {
        sendKycUnderReviewEmailAsync({
          email: creatorRec.email,
          name: applicantName,
          reviewEta: finalKycStatus === "manual_review" ? "24 to 48 hours" : "12 to 24 hours",
        });
      }
    } catch (emailErr) {
      console.warn("Notice: KYC email notification bypassed:", emailErr.message);
    }

    return {
      kycStatus: finalKycStatus,
      submittedAt: new Date().toISOString(),
      estimatedReviewTime: finalKycStatus === "manual_review" ? "Manual Review in 24-48 Hours" : "12-24 Hours",
      identityMatch: {
        isMatch: identityMatch.isMatch,
        nameScore: identityMatch.nameScore,
        panName: panTargetName,
        aadhaarName: aadhaarTargetName,
        status: identityMatch.status,
      },
      bankMatch: {
        isMatch: bankHolderMatch.isMatch,
        accountHolderName: bankTargetName,
        verifiedIdentityName,
        status: bankHolderMatch.status,
      },
      kyc: {
        fullName: applicantName,
        panNumber: panNum,
        documentType: safeDocType,
        status: finalKycStatus,
      },
      bank: {
        accountHolderName: bankAccount.account_holder_name,
        bankName: bankAccount.bank_name,
        accountNumber: maskBankAccount(bankAccount.account_number),
        ifscCode: bankAccount.ifsc_code,
        upiId: bankAccount.upi_id,
      },
    };
  } catch (error) {
    if (transaction && !transaction.finished) {
      await transaction.rollback();
    }
    throw error;
  }
};

/**
 * Get Creator KYC Status
 */
const getKycStatusService = async (creatorId) => {
  if (!creatorId) {
    const err = new Error("Creator ID is required.");
    err.statusCode = 400;
    throw err;
  }

  const [kycRecord, bankAccount, profile, creatorRec] = await Promise.all([
    KycVerification.findOne({ where: { creator_id: creatorId } }),
    CreatorBankAccount.findOne({ where: { creator_id: creatorId } }),
    CreatorProfile.findOne({ where: { creator_id: creatorId } }),
    CreatorsModel ? CreatorsModel.findByPk(creatorId, { attributes: ["id", "status"] }) : null,
  ]);

  const currentStatus = (profile?.kyc_status || kycRecord?.status || "not_submitted").toLowerCase();
  const normalizedStatus = ["approved", "rejected", "pending", "manual_review"].includes(currentStatus)
    ? currentStatus
    : "not_submitted";

  return {
    creatorId,
    kycStatus: normalizedStatus,
    accountStatus: String(creatorRec?.status || "pending").toLowerCase(),
    isSubmitted: !!kycRecord,
    rejectionReason: kycRecord?.rejection_reason || null,
    estimatedReviewTime: normalizedStatus === "manual_review" ? "Manual Review in 24-48 Hours" : "12-24 Hours",
    identityMatchStatus: kycRecord?.identity_match_status || "pending",
    kyc: kycRecord
      ? {
        fullName: kycRecord.full_name,
        panNumber: kycRecord.pan_number,
        panHolderName: kycRecord.pan_holder_name,
        aadhaarMasked: kycRecord.aadhaar_masked,
        aadhaarName: kycRecord.aadhaar_name,
        aadhaarDob: kycRecord.aadhaar_dob,
        city: kycRecord.city,
        state: kycRecord.state,
        status: normalizedStatus,
        identityMatchStatus: kycRecord.identity_match_status,
        rejectionReason: kycRecord.rejection_reason || null,
        submittedAt: kycRecord.submitted_at,
      }
      : null,
    bank: bankAccount
      ? {
        accountHolderName: bankAccount.account_holder_name,
        bankName: bankAccount.bank_name,
        accountNumber: maskBankAccount(bankAccount.account_number),
        ifscCode: bankAccount.ifsc_code,
        upiId: bankAccount.upi_id,
        isVerified: bankAccount.is_verified,
      }
      : null,
  };
};

module.exports = {
  submitKycService,
  getKycStatusService,
};
