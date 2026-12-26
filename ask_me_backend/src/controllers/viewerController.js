const User = require('../models/userModel');
const generateToken = require('../utils/generateToken');
const bcrypt = require('bcryptjs');
const Follow = require("../models/FollowModel");
const CreatorsModel = require('../models/CreatorsModel');
const CreatorProfileModel = require('../models/CreatorProfileModel');
const CreatorSocialLinkModel = require('../models/CreatorSocialLinkModel');
const DonationSession = require('../models/DonationSessionModels');
const FollowModel = require('../models/FollowModel');
const Donation = require('../models/DonationModel');
const Notification = require('../models/NotificationModel');
const UserFcmToken = require('../models/UserFcmTokenModel');
const VipMembership = require('../models/VipMembershipModel');
const UserPolicyConsent = require('../models/UserPolicyConsentModel');
const SupportTicket = require('../models/SupportTicketModel');
const ChatMessage = require('../models/ChatMessageModel');
const { sendLoginOtpWhatsApp } = require('../services/whatsappService');
const { generateAndStoreOtp, verifyStoredOtp } = require('../utils/whatsappOtpStore');
const { issueAndSendSmsOtp, verifyDatabaseSmsOtp } = require('../utils/otpService');
const { generateAndStoreEmailOtp, verifyStoredEmailOtp } = require('../utils/emailOtpStore');
const { verifyTruecallerToken } = require('../services/truecallerService');
const { sendWelcomeEmailAsync, sendEmailOtp, sendAccountDeletionEmailAsync } = require('../services/emailService');
const { normalizeMobileWithCountryCode } = require('../utils/normalizeInput');
const { Op } = require('sequelize');
const jwt = require('jsonwebtoken');
const { sequelize } = require('../config/db');

const { OAuth2Client } = require('google-auth-library');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');



const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
/**
 * @desc    Register a new Viewer (User role)
 * @route   POST /api/viewers/register
 * @access  Public
 */
const registerViewer = async (req, res, next) => {
  try {
    const { name, fullName, firstname, lastname, email, password, mobile, phone, mobileNumber, phone_number, countryCode, isAgeConfirmed } = req.body;
    if (isAgeConfirmed !== true) {
      return res.status(400).json({
        status: 'fail',
        message: 'You must confirm that you are 18+ to register.',
      });
    }
    const viewerName = (name || fullName || `${firstname || ''} ${lastname || ''}`).trim();
    const viewerEmail = (email || '').trim().toLowerCase();
    const rawMobile = mobile || phone || mobileNumber || phone_number;
    const { formatted: formattedPhone, variants: phoneVariants } = normalizeMobileWithCountryCode(rawMobile, countryCode);

    if (!viewerName || !viewerEmail || !password) {
      return res.status(400).json({
        status: 'fail',
        message: 'Please provide full name, email address, and password.',
      });
    }

    const hasLength = password.length >= 8;
    const hasUpper = /[A-Z]/.test(password);
    const hasLower = /[a-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[@$!%*?&#^()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);

    if (!hasLength || !hasUpper || !hasLower || !hasNumber || !hasSpecial) {
      return res.status(400).json({
        status: 'fail',
        message: 'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.',
      });
    }

    // Check if user with email already exists
    const existingUser = await User.findOne({ where: { email: viewerEmail } }).catch(() => null);
    if (existingUser) {
      return res.status(400).json({
        status: 'fail',
        message: 'A viewer account with this email address already exists. Please try another email.',
      });
    }
    // Check if user with phone already exists (across all country-code variants)
    if (phoneVariants.length > 0) {
      const existingphone = await User.findOne({
        where: { phone: { [Op.in]: phoneVariants } },
      });
      if (existingphone) {
        return res.status(400).json({
          status: 'fail',
          message: 'A viewer account with this phone number already exists.',
        });
      }
    }
    // Create Viewer User Record (always store phone with country code)

    const newUser = await User.create({
      name: viewerName,
      email: viewerEmail,
      password,
      phone: formattedPhone,
      role: 'viewer',
      is_age_confirmed: true,
      age_confirmed_at: new Date(),
    });

    // Trigger non-blocking asynchronous welcome email to viewer
    sendWelcomeEmailAsync({
      email: newUser.email,
      name: newUser.name,
      role: 'viewer',
    });

    const token = generateToken(newUser.id, 'viewer');

    return res.status(201).json({
      status: 'success',
      message: 'Viewer account created successfully!',
      data: {
        token,
        user: {
          id: newUser.id,
          name: newUser.name,
          email: newUser.email,
          role: newUser.role,
        },
      },
    });
  } catch (error) {
    console.error('REGISTER VIEWER ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Viewer Login
 * @route   POST /api/viewers/login
 * @access  Public
 */
const loginViewer = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const viewerEmail = (email || '').trim().toLowerCase();
    if (!viewerEmail || !password) {
      return res.status(400).json({
        status: 'fail',
        message: 'Please enter both email address and password.',
      });
    }

    // Find User by email
    const user = await User.findOne({ where: { email: viewerEmail } });
    if (!user) {
      return res.status(401).json({
        status: 'fail',
        message: 'Invalid email address or password.',
      });
    }

    // Compare Password
    const isMatch = await user.validPassword(password);
    if (!isMatch) {
      return res.status(401).json({
        status: 'fail',
        message: 'Invalid email address or password.',
      });
    }

    // Check if account has been soft-deleted / deactivated
    if (user.is_deleted) {
      if (user.scheduled_permanent_deletion_at && new Date(user.scheduled_permanent_deletion_at) <= new Date()) {
        return res.status(410).json({
          status: 'fail',
          message: 'This account has expired and was scheduled for permanent deletion.',
        });
      }

      if (req.body && req.body.recover_account) {
        // Recover account
        user.is_deleted = false;
        user.deleted_at = null;
        user.scheduled_permanent_deletion_at = null;
        await user.save();
      } else {
        return res.status(403).json({
          status: 'deactivated',
          can_recover: true,
          message: 'Your account is currently deactivated. You can recover your account during the 2-year retention period.',
          scheduled_permanent_deletion_at: user.scheduled_permanent_deletion_at,
        });
      }
    }

    const token = generateToken(user.id, user.role);

    return res.status(200).json({
      status: 'success',
      message: 'Logged in successfully!',
      data: {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      },
    });
  } catch (error) {
    console.error('LOGIN VIEWER ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Google OAuth Viewer Login / Register
 * @route   POST /api/viewers/google-auth
 * @access  Public
 */
const googleAuthViewer = async (req, res, next) => {
  try {
    const { idToken, credential, token, email, name, googleId } = req.body;
    let verifiedEmail = (email || '').trim().toLowerCase();
    let verifiedName = (name || '').trim();

    const incomingToken = idToken || credential || token;

    if (incomingToken) {
      if (process.env.GOOGLE_CLIENT_ID) {
        try {
          const ticket = await googleClient.verifyIdToken({
            idToken: incomingToken,
            audience: process.env.GOOGLE_CLIENT_ID,
          });
          const payload = ticket.getPayload();
          if (payload) {
            verifiedEmail = (payload.email || verifiedEmail).toLowerCase();
            verifiedName = payload.name || verifiedName;
          }
        } catch (tokenErr) {
          console.warn('Google ID Token verification note:', tokenErr.message);
        }
      }

      // If ID Token verification didn't yield an email (e.g. incomingToken is an OAuth access token starting with 'ya29.'),
      // query Google's UserInfo API endpoint directly using the incoming access token
      if (!verifiedEmail) {
        try {
          const userinfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${incomingToken}` },
          });
          if (userinfoRes.ok) {
            const googleProfile = await userinfoRes.json();
            if (googleProfile.email) {
              verifiedEmail = googleProfile.email.toLowerCase();
            }
            if (googleProfile.name) {
              verifiedName = googleProfile.name;
            }
          }
        } catch (userinfoErr) {
          console.warn('Google UserInfo API fetch note:', userinfoErr.message);
        }
      }
    }

    if (!verifiedEmail) {
      return res.status(400).json({
        status: 'fail',
        message: 'Google authentication email address is required.',
      });
    }

    if (!verifiedName) {
      verifiedName = verifiedEmail.split('@')[0] || 'Google Supporter';
    }

    let user = await User.findOne({ where: { email: verifiedEmail } }).catch(() => null);

    if (!user) {
      const randomPassword = 'G_' + Math.random().toString(36).slice(-8) + '!' + Date.now();
      user = await User.create({
        name: verifiedName,
        email: verifiedEmail,
        password: randomPassword,
        role: 'viewer',
      });

      // Send non-blocking welcome email to new Google OAuth viewer
      sendWelcomeEmailAsync({
        email: user.email,
        name: user.name,
        role: 'viewer',
      });
    }

    const jwtToken = generateToken(user.id, 'viewer');

    res.cookie('viewer_token', jwtToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      status: 'success',
      message: 'Authenticated with Google successfully!',
      data: {
        token: jwtToken,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      },
    });
  } catch (error) {
    console.error('GOOGLE AUTH VIEWER ERROR:', error);
    next(error);
  }
};

/**
 * Reserved usernames that viewers cannot claim
 */
const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'superadmin', 'askme', 'support', 'help', 'root',
  'api', 'creator', 'creators', 'viewer', 'viewers', 'moderator', 'official',
  'staff', 'system', 'security', 'billing', 'terms', 'privacy', 'auth',
  'login', 'register', 'dashboard', 'settings', 'profile', 'null', 'undefined',
  'live', 'stream', 'sessions', 'membership', 'vip', 'wallet', 'donations',
  'explore', 'search', 'contact', 'about', 'pay', 'faq'
]);

/**
 * Validate username format, length, characters, and reserved status
 */
const validateUsername = (rawUsername) => {
  if (!rawUsername) return { valid: false, message: 'Username cannot be empty.' };
  const username = String(rawUsername).trim().replace(/^@+/, '').toLowerCase();

  if (username.length < 3 || username.length > 30) {
    return { valid: false, message: 'Username must be between 3 and 30 characters.' };
  }

  // Must only contain letters, numbers, underscores, and periods
  // Cannot start or end with a period or underscore
  // Cannot have consecutive periods or underscores
  const pattern = /^[a-z0-9][a-z0-9_.]{1,28}[a-z0-9]$/;
  if (!pattern.test(username) || username.includes('..') || username.includes('__') || username.includes('._') || username.includes('_.')) {
    return { valid: false, message: 'Username can only contain letters, numbers, underscores, and periods, and cannot start or end with special characters.' };
  }

  if (RESERVED_USERNAMES.has(username)) {
    return { valid: false, message: `The username '${username}' is reserved. Please pick another one.` };
  }

  return { valid: true, username };
};

/**
 * Normalize and clean social media profile links
 */
const normalizeSocialLinks = (input) => {
  if (!input || typeof input !== 'object') return {};
  const validPlatforms = ['instagram', 'youtube', 'facebook', 'twitch', 'twitter'];
  const result = {};

  for (const platform of validPlatforms) {
    let val = input[platform] || (platform === 'twitter' ? (input['x'] || input['twitter']) : null);
    if (typeof val === 'string' && val.trim()) {
      val = val.trim();
      if (!val.startsWith('http://') && !val.startsWith('https://')) {
        const cleanHandle = val.replace(/^@+/, '');
        switch (platform) {
          case 'instagram':
            val = `https://instagram.com/${cleanHandle}`;
            break;
          case 'youtube':
            val = cleanHandle.startsWith('channel/') || cleanHandle.startsWith('@')
              ? `https://youtube.com/${cleanHandle}`
              : `https://youtube.com/@${cleanHandle}`;
            break;
          case 'facebook':
            val = `https://facebook.com/${cleanHandle}`;
            break;
          case 'twitch':
            val = `https://twitch.tv/${cleanHandle}`;
            break;
          case 'twitter':
            val = `https://x.com/${cleanHandle}`;
            break;
        }
      }
      result[platform] = val;
    } else {
      result[platform] = '';
    }
  }

  return result;
};

/**
 * Standardize public viewer profile response
 */
const formatViewerProfileResponse = (user) => {
  const publicData = user.toPublicJSON ? user.toPublicJSON() : (user.toJSON ? user.toJSON() : { ...user });
  delete publicData.password;

  return {
    id: user.id,
    name: user.name,
    fullName: user.name,
    username: user.username || null,
    email: user.email,
    phone: user.phone || null,
    mobile: user.phone || null,
    avatar: user.avatar || null,
    profileImage: user.avatar || null,
    bio: user.bio || '',
    country: user.country || 'India',
    socialLinks: user.social_links || {},
    emailVerifiedAt: user.email_verified_at || null,
    mobileVerifiedAt: user.mobile_verified_at || null,
    role: user.role || 'viewer',
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
};

/**
 * @desc    Get Viewer Profile
 * @route   GET /api/viewers/profile or GET /viewer/profile
 * @access  Public / Private
 */
const getViewerProfile = async (req, res, next) => {
  try {
    let userId = req.user?.id || req.user?.userId;

    // Fallback extraction from token if protect middleware was not used
    if (!userId && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      const token = req.headers.authorization.split(' ')[1];
      const secrets = [
        process.env.JWT_SECRET,
        process.env.JWT_ACCESS_SECRET,
        'ask_me_super_secret_jwt_key_2026',
        'ask_me_default_jwt_secret',
      ].filter(Boolean);

      for (const secret of secrets) {
        try {
          const decoded = jwt.verify(token, secret);
          if (decoded && (decoded.id || decoded.userId || decoded.user_id)) {
            userId = decoded.id || decoded.userId || decoded.user_id;
            break;
          }
        } catch (e) { }
      }
    }

    if (!userId && req.query.userId) {
      userId = req.query.userId;
    }

    if (!userId) {
      return res.status(401).json({
        status: 'fail',
        message: 'Authentication required to view profile.',
      });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({
        status: 'fail',
        message: 'Viewer profile not found.',
      });
    }



    return res.status(200).json({
      status: 'success',
      data: {
        user: formatViewerProfileResponse(user),
      },
    });
  } catch (error) {
    console.error('GET VIEWER PROFILE ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Update Viewer Profile
 * @route   PATCH /api/viewers/profile or PATCH /viewer/profile
 * @access  Private (JWT Protected)
 */
const updateViewerProfile = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      return res.status(401).json({
        status: 'fail',
        message: 'Unauthorized. Please log in to update your profile.',
      });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({
        status: 'fail',
        message: 'Viewer profile not found.',
      });
    }

    const {
      name,
      fullName,
      username,
      bio,
      country,
      avatar,
      socialLinks,
      social_links,
      email,
      emailOtp,
      mobile,
      phone,
      mobileOtp,
      phoneOtp,
    } = req.body;

    // 1. Full Name
    const newName = name !== undefined ? name : fullName;
    if (newName !== undefined) {
      const cleanName = String(newName || '').trim();
      if (!cleanName || cleanName.length < 2) {
        return res.status(400).json({
          status: 'fail',
          message: 'Full name must be at least 2 characters.',
        });
      }
      if (cleanName.length > 100) {
        return res.status(400).json({
          status: 'fail',
          message: 'Full name cannot exceed 100 characters.',
        });
      }
      user.name = cleanName;
    }

    // 2. Username
    if (username !== undefined && username !== null && username !== '') {
      const vResult = validateUsername(username);
      if (!vResult.valid) {
        return res.status(400).json({
          status: 'fail',
          message: vResult.message,
        });
      }

      const targetUsername = vResult.username;

      // Check if current username is unchanged
      if (!user.username || user.username.toLowerCase() !== targetUsername) {
        // Check uniqueness across viewers
        const existingUser = await User.findOne({
          where: {
            [Op.and]: [
              sequelize.where(sequelize.fn('LOWER', sequelize.col('username')), targetUsername),
              { id: { [Op.ne]: user.id } },
            ],
          },
        });

        if (existingUser) {
          return res.status(400).json({
            status: 'fail',
            message: `Username '@${targetUsername}' is already taken. Please choose another.`,
          });
        }

        // Check uniqueness across creators
        const existingCreator = await CreatorsModel.findOne({
          where: sequelize.where(sequelize.fn('LOWER', sequelize.col('username')), targetUsername),
        });

        if (existingCreator) {
          return res.status(400).json({
            status: 'fail',
            message: `Username '@${targetUsername}' is already taken by a creator. Please choose another.`,
          });
        }

        user.username = targetUsername;
      }
    }

    // 3. Bio
    if (bio !== undefined) {
      const cleanBio = String(bio || '').trim();
      if (cleanBio.length > 500) {
        return res.status(400).json({
          status: 'fail',
          message: 'Bio cannot exceed 500 characters.',
        });
      }
      user.bio = cleanBio || null;
    }

    // 4. Country
    if (country !== undefined) {
      user.country = String(country || 'India').trim().slice(0, 100) || 'India';
    }

    // 5. Avatar / Profile Picture
    if (avatar !== undefined) {
      user.avatar = avatar ? String(avatar).trim() : null;
    }

    // 6. Social Links (Instagram, YouTube, Facebook, Twitch, X/Twitter)
    const rawSocials = socialLinks !== undefined ? socialLinks : social_links;
    if (rawSocials !== undefined) {
      user.social_links = normalizeSocialLinks(rawSocials);
    }

    // 7. Secure Email Change Verification Flow
    if (email !== undefined) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (cleanEmail && cleanEmail !== (user.email || '').toLowerCase()) {
        if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
          return res.status(400).json({
            status: 'fail',
            message: 'Please provide a valid email address.',
          });
        }

        const otpCode = emailOtp || req.body.otp;
        if (!otpCode) {
          return res.status(400).json({
            status: 'fail',
            code: 'OTP_REQUIRED',
            message: 'Verification code (OTP) is required to change your email address. Please click "Send OTP" first.',
          });
        }

        const verification = verifyStoredEmailOtp(cleanEmail, otpCode);
        if (!verification.valid) {
          return res.status(400).json({
            status: 'fail',
            code: 'INVALID_OTP',
            message: verification.message || 'Invalid or expired email OTP code.',
          });
        }

        // Check if email is already taken
        const emailTaken = await User.findOne({
          where: {
            email: cleanEmail,
            id: { [Op.ne]: user.id },
          },
        });
        if (emailTaken) {
          return res.status(400).json({
            status: 'fail',
            message: 'This email address is already registered to another account.',
          });
        }

        user.email = cleanEmail;
        user.email_verified_at = new Date();
      }
    }

    // 8. Secure Mobile Change Verification Flow
    const targetPhone = mobile !== undefined ? mobile : phone;
    if (targetPhone !== undefined) {
      const cleanPhone = String(targetPhone || '').replace(/[^0-9]/g, '');
      const currentCleanPhone = String(user.phone || '').replace(/[^0-9]/g, '');

      if (cleanPhone && cleanPhone !== currentCleanPhone) {
        if (cleanPhone.length < 10) {
          return res.status(400).json({
            status: 'fail',
            message: 'Please enter a valid 10-digit mobile number.',
          });
        }

        const otpCode = mobileOtp || phoneOtp || req.body.otp;
        if (!otpCode) {
          return res.status(400).json({
            status: 'fail',
            code: 'OTP_REQUIRED',
            message: 'Verification code (OTP) is required to change your mobile number. Please click "Send OTP" first.',
          });
        }

        const verification = verifyStoredOtp(cleanPhone, otpCode);
        if (!verification.valid) {
          return res.status(400).json({
            status: 'fail',
            code: 'INVALID_OTP',
            message: verification.message || 'Invalid or expired mobile OTP code.',
          });
        }

        // Check if phone is already taken
        const phoneTaken = await User.findOne({
          where: {
            phone: cleanPhone,
            id: { [Op.ne]: user.id },
          },
        });
        if (phoneTaken) {
          return res.status(400).json({
            status: 'fail',
            message: 'This mobile number is already in use by another account.',
          });
        }

        user.phone = cleanPhone;
        user.mobile_verified_at = new Date();
      }
    }

    await user.save();

    return res.status(200).json({
      status: 'success',
      message: 'Profile updated successfully!',
      data: {
        user: formatViewerProfileResponse(user),
      },
    });
  } catch (error) {
    console.error('UPDATE VIEWER PROFILE ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Upload Viewer Profile Picture
 * @route   POST /api/viewers/profile/avatar or POST /viewer/profile/avatar
 * @access  Private (JWT Protected)
 */
const uploadViewerAvatar = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      return res.status(401).json({
        status: 'fail',
        message: 'Unauthorized. User ID not found.',
      });
    }

    if (!req.file) {
      return res.status(400).json({
        status: 'fail',
        message: 'No image file was uploaded.',
      });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({
        status: 'fail',
        message: 'Viewer not found.',
      });
    }

    const relativePath = `/uploads/profiles/${req.file.filename}`;
    const host = req.get('host') || 'localhost:5000';
    const protocol = req.protocol || 'http';
    const fullUrl = `${protocol}://${host}${relativePath}`;

    user.avatar = relativePath;
    await user.save();

    return res.status(200).json({
      status: 'success',
      message: 'Profile picture uploaded successfully!',
      data: {
        avatar: relativePath,
        url: fullUrl,
        filename: req.file.filename,
        user: formatViewerProfileResponse(user),
      },
    });
  } catch (error) {
    console.error('UPLOAD VIEWER AVATAR ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Remove Viewer Profile Picture
 * @route   DELETE /api/viewers/profile/avatar or DELETE /viewer/profile/avatar
 * @access  Private (JWT Protected)
 */
const removeViewerAvatar = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      return res.status(401).json({
        status: 'fail',
        message: 'Unauthorized. User ID not found.',
      });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({
        status: 'fail',
        message: 'Viewer not found.',
      });
    }

    user.avatar = null;
    await user.save();

    return res.status(200).json({
      status: 'success',
      message: 'Profile picture removed successfully.',
      data: {
        avatar: null,
        user: formatViewerProfileResponse(user),
      },
    });
  } catch (error) {
    console.error('REMOVE VIEWER AVATAR ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Check Username Availability
 * @route   GET /api/viewers/check-username or POST /api/viewers/check-username
 * @access  Public / Private
 */
const checkUsernameAvailability = async (req, res, next) => {
  try {
    const rawUsername = req.query.username || req.body.username;
    if (!rawUsername) {
      return res.status(400).json({
        status: 'fail',
        available: false,
        message: 'Username parameter is required.',
      });
    }

    const vResult = validateUsername(rawUsername);
    if (!vResult.valid) {
      return res.status(200).json({
        status: 'fail',
        available: false,
        message: vResult.message,
      });
    }

    const targetUsername = vResult.username;
    const currentUserId = req.user?.id || req.query.userId || null;

    // Check in users table
    const whereConditions = [
      sequelize.where(sequelize.fn('LOWER', sequelize.col('username')), targetUsername),
    ];
    if (currentUserId) {
      whereConditions.push({ id: { [Op.ne]: currentUserId } });
    }

    const existingUser = await User.findOne({
      where: { [Op.and]: whereConditions },
    });

    if (existingUser) {
      return res.status(200).json({
        status: 'success',
        available: false,
        message: `@${targetUsername} is already taken.`,
      });
    }

    // Check in creators table
    const existingCreator = await CreatorsModel.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('username')), targetUsername),
    });

    if (existingCreator) {
      return res.status(200).json({
        status: 'success',
        available: false,
        message: `@${targetUsername} is already taken by a creator.`,
      });
    }

    return res.status(200).json({
      status: 'success',
      available: true,
      message: `@${targetUsername} is available!`,
    });
  } catch (error) {
    console.error('CHECK USERNAME AVAILABILITY ERROR:', error);
    next(error);
  }
};

// In-memory Follow Store
const viewerFollowsMap = new Map(); // key: userId, value: Set of creatorIds

/**
 * @desc    Get Public Live Feed & Discover Creators
 * @route   GET /api/viewers/public/live-feed
 * @access  Public
 */
const getPublicLiveFeed = async (req, res, next) => {
  try {
    const { category, search, platform } = req.query;

    // 1. Fetch All Active Creators, Profiles, Socials, Sessions, Follows & Donations
    const creators = await CreatorsModel.findAll({
      where: { status: 'active' },
      raw: true,
    }).catch(() => []);
    const profiles = await CreatorProfileModel.findAll({ raw: true }).catch(() => []);
    const socialLinks = await CreatorSocialLinkModel.findAll({ raw: true }).catch(() => []);
    const sessions = await DonationSession.findAll({ raw: true }).catch(() => []);
    const follows = await FollowModel.findAll({ raw: true }).catch(() => []);
    const donations = await Donation.findAll({ raw: true }).catch(() => []);

    const followsMap = new Map();
    follows.forEach(f => {
      const cid = String(f.creator_id);
      followsMap.set(cid, (followsMap.get(cid) || 0) + 1);
    });

    const answeredMap = new Map();
    const pendingQueueMap = new Map();
    const totalQuestionsMap = new Map();

    donations.forEach(d => {
      const cid = String(d.creator_id);
      totalQuestionsMap.set(cid, (totalQuestionsMap.get(cid) || 0) + 1);

      if (d.status === 'read' || d.status === 'completed' || d.status === 'answered') {
        answeredMap.set(cid, (answeredMap.get(cid) || 0) + 1);
      } else if (
        (d.status === 'not_read' || d.status === 'pending' || d.status === 'unread' || !d.status) &&
        (d.payment_status === 'success' || d.payment_status === 'paid' || d.payment_status === 'completed') &&
        d.status !== 'rejected'
      ) {
        pendingQueueMap.set(cid, (pendingQueueMap.get(cid) || 0) + 1);
      }
    });

    const profileMap = new Map(profiles.map(p => [String(p.creator_id), p]));

    // Map social links by creator_id
    const socialMap = new Map();
    socialLinks.forEach(s => {
      const cid = String(s.creator_id);
      if (!socialMap.has(cid)) socialMap.set(cid, []);
      socialMap.get(cid).push({
        platform: s.platform,
        url: s.profile_url || s.url,
      });
    });

    // 2. Build Feed List
    let feedItems = creators.map(c => {
      const cid = String(c.id);
      const profile = profileMap.get(cid) || {};
      const creatorSocials = socialMap.get(cid) || [];

      // Find active or recent session for this creator
      const creatorSessions = sessions.filter(s => String(s.creator_id) === cid);
      const activeSession = creatorSessions.find(s => s.status === 'active');
      const latestSession = activeSession || creatorSessions.sort((a, b) => new Date(b.created_at || b.createdAt || 0) - new Date(a.created_at || a.createdAt || 0))[0];

      const dynamicFollowers = followsMap.get(cid) !== undefined ? followsMap.get(cid) : parseInt(profile.followers_count || 0);
      const dynamicAnswered = answeredMap.get(cid) || 0;
      const dynamicPendingQueue = pendingQueueMap.get(cid) || 0;
      const dynamicTotalQuestions = totalQuestionsMap.get(cid) || 0;

      const profileCategory = String(profile.bio || profile.category || '').trim();
      const resolvedCategory =
        profileCategory && (!latestSession?.category || latestSession.category === 'Gaming & Esports')
          ? profileCategory
          : latestSession?.category || profileCategory || '';

      const ytSocial = creatorSocials.find(
        (s) => String(s.platform || '').toLowerCase().includes('youtube') && s.url
      );
      const youtubeUrl = ytSocial?.url || profile.stream_url || '';

      return {
        creatorId: c.id,
        fullName: c.full_name || '',
        avatar: (c.profile_image && c.profile_image.trim()) || (profile.profile_image && profile.profile_image.trim()) || (profile.profileImage && profile.profileImage.trim()) || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
        bio: profile.bio || '',
        category: resolvedCategory,
        youtubeUrl,
        followersCount: dynamicFollowers,
        // rating: parseFloat(profile.rating || 4.85),
        answeredCount: dynamicAnswered,
        pendingQueue: dynamicPendingQueue,
        totalQuestions: dynamicTotalQuestions,
        isVerified: profile.is_verified !== false,
        // paidMailEnabled: profile.paid_mail_enabled !== false,
        // paidMailLink: profile.paid_mail_link || null,
        vipMembershipEnabled: profile.vip_membership_enabled !== false,
        vipMembershipLink: profile.vip_membership_link || null,
        isLive: !!activeSession,
        session: latestSession ? {
          id: latestSession.id,
          sessionCode: latestSession.session_code,
          title: latestSession.title || `${c.full_name}'s Live AMA Session`,
          category: resolvedCategory,
          description: latestSession.description || 'Pro Esports player streaming GTA V, Valorant & BGMI. Ask about settings, sensitivity & pro tips!',
          platform: latestSession.platform || latestSession.streaming_platform || 'YouTube',
          thumbnail: latestSession.thumbnail_url || c.profile_image || profile.profile_image || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=600&q=80',
          streamUrl: latestSession.stream_url || '',
          startedAt: latestSession.started_at || latestSession.created_at,
          status: latestSession.status,
          minDonationAmount: parseFloat(latestSession.min_donation_amount || profile.min_fee || 50),
          totalQuestions: dynamicTotalQuestions,
          pendingQueue: dynamicPendingQueue,
          answeredCount: dynamicAnswered,
        } : null,
        socialLinks: creatorSocials.length > 0 ? creatorSocials : [
          { platform: 'YouTube', url: '' },
          { platform: 'Twitch', url: '' },
        ],
      };
    });

    // 3. Filter by Category
    if (category && category.toLowerCase() !== 'all') {
      const catLower = category.toLowerCase().trim();
      feedItems = feedItems.filter(item => {
        const itemCat = String(item.category || '').toLowerCase();
        const itemBio = String(item.bio || '').toLowerCase();
        const sessionCat = String(item.session?.category || '').toLowerCase();
        return (
          (itemCat && (itemCat.includes(catLower) || catLower.includes(itemCat))) ||
          (itemBio && (itemBio.includes(catLower) || catLower.includes(itemBio))) ||
          (sessionCat && (sessionCat.includes(catLower) || catLower.includes(sessionCat)))
        );
      });
    }

    // 4. Filter by Search Query
    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      feedItems = feedItems.filter(item =>
        (item.fullName && item.fullName.toLowerCase().includes(q)) ||
        (item.username && item.username.toLowerCase().includes(q)) ||
        (item.cleanUsername && item.cleanUsername.toLowerCase().includes(q)) ||
        (item.category && item.category.toLowerCase().includes(q)) ||
        (item.bio && item.bio.toLowerCase().includes(q)) ||
        (item.session && item.session.title && item.session.title.toLowerCase().includes(q)) ||
        (item.session && item.session.description && item.session.description.toLowerCase().includes(q))
      );
    }

    // 5. Filter by Platform
    if (platform && platform.toLowerCase() !== 'all') {
      const pLower = platform.toLowerCase();
      feedItems = feedItems.filter(item =>
        item.session && item.session.platform.toLowerCase().includes(pLower)
      );
    }

    // Extract dynamic categories from profiles & sessions
    // const categorySet = new Set(['All']);
    // creators.forEach(c => {
    //   const cid = String(c.id);
    //   const profile = profileMap.get(cid) || {};
    //   const creatorSessions = sessions.filter(s => String(s.creator_id) === cid);
    //   if (profile.category) categorySet.add(profile.category.trim());
    //   creatorSessions.forEach(s => {
    //     if (s.category) categorySet.add(s.category.trim());
    //   });
    // });
    // // ['Gaming', 'News', 'Tech', 'Education', 'Comedy', 'Music', 'Business', 'Fitness', 'Entertainment'].forEach(cat => categorySet.add(cat));
    // const dynamicCategories = Array.from(categorySet);
    // 6. Relevance Sorting (Live active broadcasts first, then highest followers, then recency)
    feedItems.sort((a, b) => {
      // 1. Live status priority
      if (a.isLive && !b.isLive) return -1;
      if (!a.isLive && b.isLive) return 1;

      // 2. Followers count priority
      const followersDiff = (b.followersCount || 0) - (a.followersCount || 0);
      if (followersDiff !== 0) return followersDiff;

      // 3. Recency priority (Session start timestamp)
      const timeA = new Date(a.session?.startedAt || 0).getTime();
      const timeB = new Date(b.session?.startedAt || 0).getTime();
      return timeB - timeA;
    });

    const totalCount = feedItems.length;
    const pageNum = req.query.page ? parseInt(req.query.page, 10) : null;
    const limitNum = req.query.limit ? parseInt(req.query.limit, 10) : null;

    let paginatedCreators = feedItems;
    let hasMore = false;

    if (pageNum && limitNum) {
      const startIndex = (pageNum - 1) * limitNum;
      const endIndex = pageNum * limitNum;
      paginatedCreators = feedItems.slice(startIndex, endIndex);
      hasMore = endIndex < totalCount;
    }

    return res.status(200).json({
      status: 'success',
      total: totalCount,
      page: pageNum || 1,
      limit: limitNum || totalCount,
      hasMore,
      data: {
        creators: paginatedCreators,
        totalCreators: totalCount,
        hasMore,
        activeLiveCount: feedItems.filter(i => i.isLive).length,
      },
    });
  } catch (error) {
    console.error('GET PUBLIC LIVE FEED ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Get Public Creator Profile by Username
 * @route   GET /api/viewers/public/creators/:username
 * @access  Public
 */
const getCreatorPublicProfile = async (req, res, next) => {
  try {
    const targetUsername = String(req.params.username || '').replace(/^@+/, '').toLowerCase();

    const creators = await CreatorsModel.findAll({ raw: true }).catch(() => []);
    const creator = creators.find(c => String(c.username || '').toLowerCase() === targetUsername || String(c.id) === targetUsername);

    if (!creator) {
      return res.status(404).json({
        status: 'fail',
        message: `Creator @${targetUsername} not found.`,
      });
    }

    const profile = await CreatorProfileModel.findOne({ where: { creator_id: creator.id }, raw: true }).catch(() => null);
    const socials = await CreatorSocialLinkModel.findAll({ where: { creator_id: creator.id }, raw: true }).catch(() => []);
    const sessions = await DonationSession.findAll({ where: { creator_id: creator.id }, raw: true }).catch(() => []);
    // Get total followers
    const followCount = await FollowModel.count({
      where: {
        creator_id: creator.id,
      },
    }).catch(() => 0);
    const creatorDonations = await Donation.findAll({
      where: { creator_id: creator.id },
      raw: true,
    }).catch(() => []);

    const activeSession = sessions.find(s => s.status === 'active');
    const pastSessions = sessions
      .filter(s => s.status !== 'active')
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

    return res.status(200).json({
      status: 'success',
      data: {
        creator: {
          id: creator.id,
          fullName: creator.full_name,
          username: `@${creator.username}`,
          cleanUsername: creator.username,
          avatar: creator.profile_image || profile?.profile_image || profile?.profileImage || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
          bio: profile?.bio || 'Official AskMe Studio Creator',
          category: profile?.category || 'Content Creator',
          country: creator.country || '',
          followersCount: followCount,
          isLive: !!activeSession,
          activeSession: activeSession ? {
            id: activeSession.id,
            sessionCode: activeSession.session_code,
            title: activeSession.title,
            category: activeSession.category,
            description: activeSession.description,
            thumbnail: activeSession.thumbnail_url,
            platform: activeSession.platform || activeSession.streaming_platform || 'YouTube',
            streamUrl: activeSession.stream_url,
            startedAt: activeSession.started_at,
          } : null,
          socialLinks: socials.map(s => ({ platform: s.platform, url: s.platform_url || s.url })),
          pastSessions: pastSessions.map(s => {
            const sessionDonations = creatorDonations.filter(d => String(d.session_id) === String(s.id));
            const totalQuestions = sessionDonations.filter(d => d.status === 'not_read').length;
            const answeredCount = sessionDonations.filter(d =>
              (d.status === 'read')
            ).length;

            return {
              id: s.id,
              sessionCode: s.session_code,
              title: s.title,
              category: s.category,
              platform: s.platform || 'YouTube',
              createdAt: s.created_at || s.createdAt,
              status: s.status,
              totalQuestions,
              answeredCount,
            };
          }),
        },
      },
    });
  } catch (error) {
    console.error('GET CREATOR PUBLIC PROFILE ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Toggle Follow Creator
 * @route   POST /api/viewers/follow
 * @access  Public / Private
 */
const toggleFollowCreator = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.body.userId || req.query.userId;
    const { creatorId } = req.body;

    if (!userId) {
      return res.status(401).json({
        status: "fail",
        message: "Viewer authentication required.",
      });
    }

    if (!creatorId || creatorId === 'undefined' || creatorId === 'null' || isNaN(Number(creatorId))) {
      return res.status(400).json({
        status: "fail",
        message: "Valid numeric creatorId is required.",
      });
    }

    // Prevent creator following himself
    if (String(userId) === String(creatorId)) {
      return res.status(400).json({
        status: "fail",
        message: "You cannot follow yourself.",
      });
    }

    // Check creator exists
    const creator = await CreatorsModel.findByPk(creatorId);

    if (!creator) {
      return res.status(404).json({
        status: "fail",
        message: "Creator not found.",
      });
    }

    // Check existing follow
    const existingFollow = await Follow.findOne({
      where: {
        viewer_id: userId,
        creator_id: creatorId,
      },
    });

    let isFollowing;

    if (existingFollow) {
      await existingFollow.destroy();
      isFollowing = false;
    } else {
      await Follow.create({
        viewer_id: userId,
        creator_id: creatorId,
      });

      isFollowing = true;
    }

    const followingCount = await Follow.count({
      where: {
        viewer_id: userId,
      },
    });

    return res.status(200).json({
      status: "success",
      isFollowing,
      followingCount,
      message: isFollowing
        ? "Creator followed!"
        : "Creator unfollowed.",
    });

  } catch (error) {
    console.error("TOGGLE FOLLOW ERROR:", error);
    next(error);
  }
};

/**
 * @desc    Get Followed Creators for Viewer
 * @route   GET /api/viewers/following
 * @access  Public / Private
 */
const getFollowingCreators = async (req, res, next) => {
  try {
    // Get user from authenticated JWT or query param
    const userId = req.user?.id || req.query.userId;
    const { page = 1, limit = 6, search, q } = req.query;
    const searchQuery = (search || q || '').trim().toLowerCase();

    if (!userId) {
      return res.status(200).json({
        status: "success",
        followingIds: [],
        data: {
          creators: [],
          total: 0,
          pagination: {
            page: 1,
            limit: parseInt(limit, 10) || 6,
            total: 0,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        },
      });
    }

    // Get all creators followed by this user
    const follows = await Follow.findAll({
      where: {
        viewer_id: userId,
      },
      attributes: ["creator_id"],
      order: [["created_at", "DESC"]],
    });

    const followingIds = follows.map((follow) =>
      String(follow.creator_id)
    );

    if (followingIds.length === 0) {
      return res.status(200).json({
        status: "success",
        followingIds: [],
        data: {
          creators: [],
          total: 0,
          pagination: {
            page: 1,
            limit: parseInt(limit, 10) || 6,
            total: 0,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        },
      });
    }

    // Fetch details for followed creators
    const creators = await CreatorsModel.findAll({ raw: true }).catch(() => []);
    const profiles = await CreatorProfileModel.findAll({ raw: true }).catch(() => []);
    const socialLinks = await CreatorSocialLinkModel.findAll({ raw: true }).catch(() => []);
    const sessions = await DonationSession.findAll({ raw: true }).catch(() => []);
    const allFollows = await FollowModel.findAll({ raw: true }).catch(() => []);
    const donations = await Donation.findAll({ raw: true }).catch(() => []);

    const followsMap = new Map();
    allFollows.forEach((f) => {
      const cid = String(f.creator_id);
      followsMap.set(cid, (followsMap.get(cid) || 0) + 1);
    });

    const answeredMap = new Map();
    const pendingQueueMap = new Map();
    const totalQuestionsMap = new Map();

    donations.forEach((d) => {
      const cid = String(d.creator_id);
      totalQuestionsMap.set(cid, (totalQuestionsMap.get(cid) || 0) + 1);

      if (d.status === 'answered' || d.status === 'completed') {
        answeredMap.set(cid, (answeredMap.get(cid) || 0) + 1);
      } else if (
        (d.payment_status === 'success' || d.payment_status === 'paid' || d.status === 'pending' || d.status === 'unread' || d.status === 'not_read') &&
        d.status !== 'rejected'
      ) {
        pendingQueueMap.set(cid, (pendingQueueMap.get(cid) || 0) + 1);
      }
    });

    const profileMap = new Map(profiles.map((p) => [String(p.creator_id), p]));

    const socialMap = new Map();
    socialLinks.forEach((s) => {
      const cid = String(s.creator_id);
      if (!socialMap.has(cid)) socialMap.set(cid, []);
      socialMap.get(cid).push({
        platform: s.platform,
        url: s.profile_url || s.url,
      });
    });

    // Map followed creators in order of following
    let followedCreatorsList = followingIds.map((cid) => {
      const c = creators.find((cr) => String(cr.id) === cid);
      if (!c) return null;

      const profile = profileMap.get(cid) || {};
      const creatorSocials = socialMap.get(cid) || [];
      const creatorSessions = sessions.filter((s) => String(s.creator_id) === cid);
      const activeSession = creatorSessions.find((s) => s.status === 'active');
      const latestSession = activeSession || creatorSessions.sort((a, b) => new Date(b.created_at || b.createdAt || 0) - new Date(a.created_at || a.createdAt || 0))[0];

      const cleanUsername = String(c.username || 'creator').replace(/^@+/, '');
      const dynamicFollowers = followsMap.get(cid) !== undefined ? followsMap.get(cid) : parseInt(profile.followers_count || 0);
      const dynamicAnswered = answeredMap.get(cid) || 0;
      const dynamicPendingQueue = pendingQueueMap.get(cid) || 0;
      const dynamicTotalQuestions = totalQuestionsMap.get(cid) || 0;

      return {
        creatorId: c.id,
        id: c.id,
        fullName: c.full_name || '',
        username: `@${cleanUsername}`,
        cleanUsername: cleanUsername,
        avatar: (c.profile_image && c.profile_image.trim()) || (profile.profile_image && profile.profile_image.trim()) || (profile.profileImage && profile.profileImage.trim()) || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
        bio: profile.bio || '',
        category: latestSession?.category || profile.category || 'Gaming',
        minFee: parseFloat(profile.min_fee || latestSession?.min_donation_amount || 50),
        followersCount: dynamicFollowers,
        rating: parseFloat(profile.rating || 4.85),
        answeredCount: dynamicAnswered,
        pendingQueue: dynamicPendingQueue,
        totalQuestions: dynamicTotalQuestions,
        isVerified: profile.is_verified !== false,
        paidMailEnabled: profile.paid_mail_enabled !== false,
        paidMailLink: profile.paid_mail_link || null,
        vipMembershipEnabled: profile.vip_membership_enabled !== false,
        vipMembershipLink: profile.vip_membership_link || null,
        isLive: !!activeSession,
        session: latestSession ? {
          id: latestSession.id,
          sessionCode: latestSession.session_code,
          title: latestSession.title || `${c.full_name}'s Live AMA Session`,
          category: latestSession.category || 'General',
          description: latestSession.description || '',
          platform: latestSession.platform || latestSession.streaming_platform || 'YouTube',
          thumbnail: latestSession.thumbnail_url || c.profile_image || profile.profile_image || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=600&q=80',
          streamUrl: latestSession.stream_url || '',
          startedAt: latestSession.started_at || latestSession.created_at,
          status: latestSession.status,
          minDonationAmount: parseFloat(latestSession.min_donation_amount || profile.min_fee || 50),
          totalQuestions: dynamicTotalQuestions,
          pendingQueue: dynamicPendingQueue,
          answeredCount: dynamicAnswered,
        } : null,
        socialLinks: creatorSocials.length > 0 ? creatorSocials : [
          { platform: 'YouTube', url: 'https://youtube.com' },
          { platform: 'Twitch', url: 'https://twitch.tv' },
        ],
      };
    }).filter(Boolean);

    // Optional Search Filter
    if (searchQuery) {
      followedCreatorsList = followedCreatorsList.filter((item) =>
        item.fullName.toLowerCase().includes(searchQuery) ||
        item.username.toLowerCase().includes(searchQuery) ||
        item.cleanUsername.toLowerCase().includes(searchQuery) ||
        item.category.toLowerCase().includes(searchQuery)
      );
    }

    // Pagination calculations
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 6));
    const totalCount = followedCreatorsList.length;
    const totalPages = Math.ceil(totalCount / limitNum) || 1;
    const validPage = Math.min(pageNum, totalPages);
    const paginatedCreators = followedCreatorsList.slice((validPage - 1) * limitNum, validPage * limitNum);

    return res.status(200).json({
      status: "success",
      followingIds,
      data: {
        creators: paginatedCreators,
        total: totalCount,
        pagination: {
          page: validPage,
          limit: limitNum,
          total: totalCount,
          totalPages,
          hasNextPage: validPage < totalPages,
          hasPrevPage: validPage > 1,
        },
      },
    });
  } catch (error) {
    console.error("GET FOLLOWING ERROR:", error);
    next(error);
  }
};

/**
 * @desc    Get All Live Questions / Donations Asked by Viewer
 * @route   GET /api/viewers/my-questions
 * @access  Public / Private
 */
const getViewerQuestions = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.query.userId || req.query.viewerId;
    const viewerEmail = req.user?.email || req.query.email;
    const sessionId = req.query.sessionId || req.params.sessionId;
    const { Op } = require('sequelize');

    let DonationModel = null;
    try { DonationModel = require('../models/DonationModel'); } catch (e) { }

    let questions = [];

    if (DonationModel) {
      let whereClause = { payment_status: 'success' };
      if (sessionId) {
        whereClause.session_id = sessionId;
      }
      if (userId && viewerEmail) {
        whereClause[Op.or] = [
          { viewer_id: String(userId) },
          { viewer_email: viewerEmail }
        ];
      } else if (userId) {
        whereClause.viewer_id = String(userId);
      } else if (viewerEmail) {
        whereClause.viewer_email = viewerEmail;
      }

      const records = await DonationModel.findAll({
        where: whereClause,
        order: [['created_at', 'DESC']],
        limit: 100
      });

      const creators = await CreatorsModel.findAll({ raw: true }).catch(() => []);
      const sessions = await DonationSession.findAll({ raw: true }).catch(() => []);
      const creatorMap = new Map();
      const sessionMap = new Map();

      creators.forEach(c => creatorMap.set(String(c.id), c));
      sessions.forEach(s => sessionMap.set(String(s.id), s));

      questions = records.map(d => {
        const creatorObj = creatorMap.get(String(d.creator_id)) || {};
        const sessionObj = sessionMap.get(String(d.session_id)) || {};
        return {
          id: d.id,
          donationUuid: d.donation_uuid,
          creatorId: d.creator_id,
          creatorName: creatorObj.full_name || 'Live Creator Host',
          creatorAvatar: creatorObj.profile_image || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
          sessionTitle: sessionObj.title || 'Live Broadcast Session',
          sessionCode: sessionObj.session_code || '',
          sessionStatus: sessionObj.status || 'closed',
          amount: parseFloat(d.amount || 0),
          message: d.message || '',
          paidAt: d.paid_at || d.createdAt,
          isVip: !!d.is_vip,
          status: d.status || 'not_read',
        };
      });

      if (!sessionId) {
        questions = questions.filter(q => q.sessionStatus === 'active');
      }
    }

    return res.status(200).json({
      status: 'success',
      data: {
        questions,
        totalQuestions: questions.length
      }
    });
  } catch (error) {
    console.error('GET VIEWER QUESTIONS ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Get All Past Broadcast Streams / Sessions for Viewers
 * @route   GET /api/viewers/public/past-streams
 * @access  Public
 */
const getPublicPastStreams = async (req, res, next) => {
  try {
    const { category, search, q, page = 1, limit = 10 } = req.query;
    const searchQuery = (search || q || '').trim();
    const userId = req.user?.id || req.query.userId || req.query.viewerId;
    const viewerEmail = req.user?.email || req.query.email;
    const { Op } = require('sequelize');

    let DonationModel = null;
    try { DonationModel = require('../models/DonationModel'); } catch (e) { }

    let targetSessionIds = new Set();
    let viewerQuestionsBySession = new Map();

    if (DonationModel && (userId || viewerEmail)) {
      let whereClause = { payment_status: 'success' };
      if (userId && viewerEmail) {
        whereClause[Op.or] = [
          { viewer_id: String(userId) },
          { viewer_email: viewerEmail }
        ];
      } else if (userId) {
        whereClause.viewer_id = String(userId);
      } else if (viewerEmail) {
        whereClause.viewer_email = viewerEmail;
      }

      const viewerDonations = await DonationModel.findAll({
        where: whereClause,
        order: [['created_at', 'DESC']]
      }).catch(() => []);

      viewerDonations.forEach(d => {
        if (d.session_id) {
          const sId = String(d.session_id);
          targetSessionIds.add(sId);
          viewerQuestionsBySession.set(sId, (viewerQuestionsBySession.get(sId) || 0) + 1);
        }
      });
    }

    let pastSessions = [];

    if (DonationSession) {
      if (targetSessionIds.size > 0) {
        pastSessions = await DonationSession.findAll({
          where: {
            id: { [Op.in]: Array.from(targetSessionIds) },
            status: { [Op.ne]: 'active' },
          },
          order: [['started_at', 'DESC'], ['created_at', 'DESC']],
        });
      } else if (!userId && !viewerEmail) {
        pastSessions = await DonationSession.findAll({
          where: {
            status: { [Op.ne]: 'active' },
          },
          order: [['started_at', 'DESC'], ['created_at', 'DESC']],
        });
      }
    }

    const creators = await CreatorsModel.findAll({ raw: true }).catch(() => []);
    const profiles = await CreatorProfileModel.findAll({ raw: true }).catch(() => []);
    const creatorMap = new Map();
    const profileMap = new Map();

    creators.forEach(c => creatorMap.set(String(c.id), c));
    profiles.forEach(p => profileMap.set(String(p.creator_id), p));

    let formatted = await Promise.all(pastSessions.map(async (s) => {
      const creatorObj = creatorMap.get(String(s.creator_id)) || {};
      const profileObj = profileMap.get(String(s.creator_id)) || {};
      const cleanUsername = String(creatorObj.username || 'creator').replace(/^@+/, '');

      const askedByViewerCount = viewerQuestionsBySession.get(String(s.id)) || 0;

      let questionCount = s.total_donations || 0;
      if (DonationModel) {
        questionCount = await DonationModel.count({
          where: { session_id: s.id, payment_status: 'success' }
        }).catch(() => s.total_donations || 0);
      }

      const profileCategory = String(profileObj.bio || profileObj.category || '').trim();
      const effectiveCategory =
        profileCategory && (!s.category || s.category === '' || s.category === 'Gaming & Esports')
          ? profileCategory
          : s.category || profileCategory || '';

      return {
        id: s.id,
        sessionCode: s.session_code,
        title: s.title || `${creatorObj.full_name || 'Creator'}'s Live Session`,
        category: effectiveCategory,
        description: s.description || '',
        thumbnailUrl: s.thumbnail_url || creatorObj.profile_image || profileObj.profile_image || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=600&q=80',
        streamUrl: s.stream_url || '',
        streamingPlatform: s.streaming_platform || s.platform || '',
        status: s.status || '',
        startedAt: s.started_at || s.createdAt,
        endedAt: s.ended_at || s.ends_at || s.updatedAt,
        totalDonations: questionCount || s.total_donations || 0,
        viewerQuestionsCount: askedByViewerCount,
        totalAmount: s.total_amount || 0,
        creator: {
          id: s.creator_id,
          fullName: creatorObj.full_name || '',
          username: `@${cleanUsername}`,
          avatar: creatorObj.profile_image || profileObj.profile_image || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
        }
      };
    }));

    if (category && category.toLowerCase() !== 'all') {
      const catLower = category.toLowerCase().trim();
      formatted = formatted.filter(item => {
        const itemCategory = String(item.category || '').toLowerCase();
        return itemCategory.includes(catLower) || catLower.includes(itemCategory);
      });
    }

    if (searchQuery) {
      const searchTerms = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
      formatted = formatted.filter(item => {
        const searchableText = [
          item.title,
          item.description,
          item.category,
          item.sessionCode,
          item.creator?.fullName,
          item.creator?.username,
        ].filter(Boolean).join(' ').toLowerCase();

        return searchTerms.every(term => searchableText.includes(term));
      });
    }

    // Pagination calculations
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const totalCount = formatted.length;
    const totalPages = Math.ceil(totalCount / limitNum) || 1;
    const validPage = Math.min(pageNum, totalPages);
    const paginatedSessions = formatted.slice((validPage - 1) * limitNum, validPage * limitNum);

    return res.status(200).json({
      status: 'success',
      data: {
        sessions: paginatedSessions,
        totalSessions: totalCount,
        pagination: {
          page: validPage,
          limit: limitNum,
          total: totalCount,
          totalPages,
          hasNextPage: validPage < totalPages,
          hasPrevPage: validPage > 1,
        }
      }
    });
  } catch (error) {
    console.error('GET PUBLIC PAST STREAMS ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Get Dynamic Categories List for Viewers
 * @route   GET /api/viewers/public/categories
 * @access  Public
 */
const getPublicCategories = async (req, res, next) => {
  try {

    const profiles = await CreatorProfileModel.findAll({ raw: true }).catch(() => []);
    const sessions = await DonationSession.findAll({ raw: true }).catch(() => []);

    const categorySet = new Set();
    categorySet.add("All");

    profiles.forEach(p => {
      if (p.category && String(p.category).trim()) {
        categorySet.add(String(p.category).trim());
      }
    });

    sessions.forEach(s => {
      if (s.category && String(s.category).trim()) {
        categorySet.add(String(s.category).trim());
      }
    });

    // const categories = Array.from(categorySet);
    const categories = [
      'All',
      'Gaming',
      'News',
      'Tech',
      'Education',
      'Comedy',
      'Music',
      'Business',
      'Fitness',
      'Entertainment',
      'Politics'
    ];
    return res.status(200).json({
      status: "success",
      total: categories.length,
      categories,
    });
  } catch (error) {
    console.error("GET PUBLIC CATEGORIES ERROR:", error);
    next(error);
  }
};

/**
 * @desc    Send WhatsApp OTP to Viewer
 * @route   POST /api/viewers/whatsapp-otp/send
 * @access  Public
 */
const sendWhatsAppOtpViewer = async (req, res, next) => {
  try {
    const { mobile, phone, type, isRegister } = req.body;
    const rawPhone = mobile || phone;
    const cleanPhone = String(rawPhone || '').replace(/[^0-9]/g, '');

    let tenDigit = cleanPhone;
    if (tenDigit.length === 12 && tenDigit.startsWith('91')) {
      tenDigit = tenDigit.slice(2);
    }

    if (!tenDigit || tenDigit.length !== 10) {
      return res.status(400).json({
        status: 'fail',
        message: 'Invalid mobile number. Please enter a valid 10-digit phone number.',
      });
    }

    const isRegistrationFlow = type === 'register' || isRegister === true || type !== 'login';

    // DB Validation: Skip blocking check during login flow to allow seamless WhatsApp 1-tap sign-in / auto-register
    // (matches sendSmsOtpViewer behavior)

    const { cleanPhone: targetPhoneOtp, otp } = generateAndStoreOtp(tenDigit);

    // Send WhatsApp OTP template message using askme_login_otp
    await sendLoginOtpWhatsApp({
      phone: targetPhoneOtp,
      otp,
      expiresMinutes: 5,
    });

    console.log(`[WhatsApp OTP Viewer] Code ${otp} generated and sent to ${targetPhoneOtp} (Flow: ${isRegistrationFlow ? 'register' : 'login'})`);

    return res.status(200).json({
      status: 'success',
      message: 'Verification code sent to your WhatsApp number!',
      expiresMinutes: 5,
      phone: targetPhoneOtp,
      ...(process.env.NODE_ENV !== 'production' ? { debugOtp: otp } : {}),
    });
  } catch (error) {
    console.error('SEND WHATSAPP OTP VIEWER ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Send SMS OTP to Viewer via BhashSMS
 * @route   POST /api/viewers/sms-otp/send
 * @access  Public
 */
const sendSmsOtpViewer = async (req, res, next) => {
  try {
    const { mobile, phone, type, isRegister } = req.body || {};
    const rawPhone = mobile || phone;
    const cleanPhone = String(rawPhone || '').replace(/[^0-9]/g, '');

    if (!cleanPhone) {
      return res.status(400).json({
        status: 'fail',
        message: 'Please provide a valid mobile number.',
      });
    }

    let targetPhone = cleanPhone;
    if (targetPhone.length === 12 && targetPhone.startsWith('91')) {
      targetPhone = targetPhone.slice(2);
    }

    const tenDigit = targetPhone.slice(-10);

    if (tenDigit.length !== 10) {
      return res.status(400).json({
        status: 'fail',
        message: 'Please enter a valid 10-digit mobile number.',
      });
    }

    const isRegistrationFlow = type === 'register' || isRegister === true || type !== 'login';
    const clientIp = req.ip || req.headers['x-forwarded-for'] || null;

    const { phone: targetPhoneOtp, expiresMinutes, cooldownSeconds } = await issueAndSendSmsOtp({
      phone: tenDigit,
      purpose: isRegistrationFlow ? 'register' : 'login',
      clientIp,
    });

    return res.status(200).json({
      status: 'success',
      message: 'Verification code sent via SMS to your mobile number!',
      expiresMinutes,
      cooldownSeconds,
      phone: targetPhoneOtp,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        status: 'fail',
        message: error.message,
      });
    }
    console.error('SEND SMS OTP VIEWER ERROR:', error);
    next(error);
  }
};


/**
 * @desc    Verify WhatsApp OTP and Login Viewer
 * @route   POST /api/viewers/whatsapp-otp/verify
 * @access  Public
 */
const verifyWhatsAppOtpViewer = async (req, res, next) => {
  try {
    const { mobile, phone, otp, type, isRegister, userId } = req.body;
    const rawPhone = mobile || phone;
    const cleanPhone = String(rawPhone || '').replace(/[^0-9]/g, '');

    if (!cleanPhone || !otp) {
      return res.status(400).json({
        status: 'fail',
        message: 'Mobile number and 6-digit OTP code are required.',
      });
    }

    const dbVerification = await verifyDatabaseSmsOtp(cleanPhone, otp);
    const verification = dbVerification.found
      ? dbVerification
      : verifyStoredOtp(cleanPhone, otp);
    if (!verification.valid) {
      return res.status(400).json({
        status: 'fail',
        message: verification.message,
      });
    }

    const isRegistrationFlow = type === 'register' || isRegister === true || type !== 'login';
    if (isRegistrationFlow) {
      if (userId) {
        let targetPhone = cleanPhone;
        if (targetPhone.length === 12 && targetPhone.startsWith('91')) {
          targetPhone = targetPhone.slice(2);
        }
        const tenDigit = targetPhone.slice(-10);
        const fullPhone = `91${tenDigit}`;
        const existingUser = await User.findByPk(userId);
        if (!existingUser) {
          return res.status(404).json({
            status: 'fail',
            message: 'Viewer account not found.',
          });
        }
        await existingUser.update({ phone: fullPhone });
      }
      return res.status(200).json({
        status: 'success',
        message: 'Mobile number verified successfully!',
      });
    }

    // Find existing viewer by phone or whatsapp email
    let targetPhone = cleanPhone;
    if (targetPhone.length === 12 && targetPhone.startsWith('91')) {
      targetPhone = targetPhone.slice(2);
    }

    const tenDigit = targetPhone.slice(-10);
    const fullPhone = `91${tenDigit}`;

    let user = await User.findOne({
      where: {
        [Op.or]: [
          { phone: fullPhone },
          { phone: tenDigit },
          { phone: `+91${tenDigit}` },
        ],
      },
    }).catch(() => null);



    if (!user) {
      return res.status(400).json({
        status: 'fail',
        message: 'This mobile number is not registered. Please use a registered number.',
      });
    }

    const token = generateToken(user.id, user.role);

    return res.status(200).json({
      status: 'success',
      message: 'WhatsApp authentication successful!',
      data: {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
        },
      },
    });
  } catch (error) {
    console.error('VERIFY WHATSAPP OTP VIEWER ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Send Email OTP to Viewer for Email Verification
 * @route   POST /api/viewers/email-otp/send
 * @access  Public
 */
const sendEmailOtpViewer = async (req, res, next) => {
  try {
    const { email } = req.body;
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      return res.status(400).json({
        status: 'fail',
        message: 'Please enter a valid email address.',
      });
    }

    const { otp } = generateAndStoreEmailOtp(cleanEmail);

    await sendEmailOtp({ email: cleanEmail, otp });

    return res.status(200).json({
      status: 'success',
      message: 'Verification code sent to your email (expires in 10 minutes).',
      expiresMinutes: 10,
      ...(process.env.NODE_ENV !== 'production' ? { debugOtp: otp } : {}),
    });
  } catch (error) {
    console.error('SEND EMAIL OTP VIEWER ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Verify Email OTP for Viewer
 * @route   POST /api/viewers/email-otp/verify
 * @access  Public
 */
const verifyEmailOtpViewer = async (req, res, next) => {
  try {
    const { email, otp } = req.body;
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanEmail || !otp) {
      return res.status(400).json({
        status: 'fail',
        message: 'Email address and 6-digit OTP code are required.',
      });
    }

    const verification = verifyStoredEmailOtp(cleanEmail, otp);
    if (!verification.valid) {
      return res.status(400).json({
        status: 'fail',
        message: verification.message,
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Email address verified successfully!',
    });
  } catch (error) {
    console.error('VERIFY EMAIL OTP VIEWER ERROR:', error);
    next(error);
  }
};

const { truecallerAuthViewer } = require('./truecaller.controller');

/**
 * @desc    Change Viewer Password
 * @route   POST /api/viewers/change-password or POST /viewer/change-password
 * @access  Private (JWT Protected)
 */
const changeViewerPassword = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      return res.status(401).json({
        status: 'fail',
        message: 'Unauthorized. Please log in to change your password.',
      });
    }

    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        status: 'fail',
        message: 'Both current password and new password are required.',
      });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({
        status: 'fail',
        message: 'Viewer account not found.',
      });
    }

    // Verify current password
    const isCurrentMatch = await user.validPassword(currentPassword);
    if (!isCurrentMatch) {
      return res.status(400).json({
        status: 'fail',
        message: 'Current password is incorrect. Please enter your correct current password.',
      });
    }

    // Check if new password is same as current password
    if (currentPassword === newPassword) {
      return res.status(400).json({
        status: 'fail',
        message: 'New password cannot be the same as your current password.',
      });
    }

    // Check confirm password if provided
    if (confirmPassword && newPassword !== confirmPassword) {
      return res.status(400).json({
        status: 'fail',
        message: 'New password and confirm password do not match.',
      });
    }

    // Validate new password strength
    const hasLength = newPassword.length >= 8;
    const hasUpper = /[A-Z]/.test(newPassword);
    const hasLower = /[a-z]/.test(newPassword);
    const hasNumber = /[0-9]/.test(newPassword);
    const hasSpecial = /[@$!%*?&#^()_+\-=\[\]{};':"\\|,.<>\/?]/.test(newPassword);

    if (!hasLength || !hasUpper || !hasLower || !hasNumber || !hasSpecial) {
      return res.status(400).json({
        status: 'fail',
        message: 'New password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.',
      });
    }

    // Update password (userModel beforeUpdate hook will automatically hash with bcrypt)
    user.password = newPassword;
    await user.save();

    return res.status(200).json({
      status: 'success',
      message: 'Password changed successfully! Please use your new password next time you log in.',
    });
  } catch (error) {
    console.error('CHANGE VIEWER PASSWORD ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Delete Viewer Account & Anonymize Associated Records
 * @route   DELETE /api/viewers/account
 * @access  Private (JWT Protected - Viewer role only)
 */
const deleteViewerAccount = async (req, res, next) => {
  let transaction = null;
  try {
    const authUserId = req.user?.id || req.user?.userId;

    if (!authUserId) {
      return res.status(401).json({
        status: 'fail',
        message: 'Unauthorized. Authentication token required.',
      });
    }

    // Ensure the authenticated user can only delete their own account
    const requestedId = req.params?.id || req.body?.id || req.query?.id;
    if (requestedId && String(requestedId) !== String(authUserId)) {
      return res.status(403).json({
        status: 'fail',
        message: 'Forbidden. You can only delete your own account.',
      });
    }

    const userId = authUserId;

    // Fetch user and verify existence
    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({
        status: 'fail',
        message: 'Viewer profile not found or already deleted.',
      });
    }

    // Role check: Only viewers can deactivate accounts through this endpoint (strictly enforce role === 'viewer')
    if (!user.role || String(user.role).trim().toLowerCase() !== 'viewer') {
      return res.status(403).json({
        status: 'fail',
        message: 'Access denied. Only viewer accounts can be deactivated through this endpoint.',
      });
    }

    // Prevent duplicate processing & duplicate email notifications
    if (user.is_deleted) {
      return res.status(200).json({
        status: 'success',
        message: 'Your account deletion request has already been processed. A confirmation email was sent to your registered address.',
        data: {
          status: 'PENDING_DELETION',
          deleted_at: user.deleted_at,
          scheduled_permanent_deletion_at: user.scheduled_permanent_deletion_at,
        },
      });
    }

    // Stage 1: Soft Delete & Update Status to PENDING_DELETION
    const now = new Date();
    const scheduledDeletion = new Date(now);
    scheduledDeletion.setFullYear(scheduledDeletion.getFullYear() + 2);

    await user.update({
      is_deleted: true,
      deleted_at: now,
      scheduled_permanent_deletion_at: scheduledDeletion,
    });

    // Invalidate FCM device tokens
    await UserFcmToken.destroy({ where: { user_id: userId } }).catch(() => { });

    // Clear all authentication cookies
    res.clearCookie('askme_viewer_token', { path: '/' });
    res.clearCookie('askme_viewer_user', { path: '/' });
    res.clearCookie('askme_token', { path: '/' });
    res.clearCookie('askme_user', { path: '/' });

    const deletionDateStr = now.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const scheduledDeletionDateStr = scheduledDeletion.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    // Trigger existing email service for Account Deletion Confirmation
    sendAccountDeletionEmailAsync({
      email: user.email,
      name: user.name,
      deletionDate: deletionDateStr,
      scheduledDeletionDate: scheduledDeletionDateStr,
    });

    console.log(`[Account Deactivation] Viewer account #${userId} (${user.email || user.name}) marked as PENDING_DELETION. Scheduled permanent deletion at: ${scheduledDeletion.toISOString()}`);

    return res.status(200).json({
      status: 'success',
      message: 'Your request to delete your AskMe account has been successfully processed. A confirmation email has been sent to your registered email address.',
      data: {
        status: 'PENDING_DELETION',
        deleted_at: now,
        scheduled_permanent_deletion_at: scheduledDeletion,
      },
    });
  } catch (error) {
    console.error('DEACTIVATE VIEWER ACCOUNT ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Recover / Reactivate a deactivated Viewer Account
 * @route   POST /api/viewers/recover-account
 * @access  Public
 */
const recoverViewerAccount = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const cleanEmail = (email || '').trim().toLowerCase();

    if (!cleanEmail || !password) {
      return res.status(400).json({
        status: 'fail',
        message: 'Please provide both email address and password.',
      });
    }

    const user = await User.findOne({ where: { email: cleanEmail } });
    if (!user) {
      return res.status(404).json({
        status: 'fail',
        message: 'No viewer account found with this email address.',
      });
    }

    if (!user.is_deleted) {
      return res.status(400).json({
        status: 'fail',
        message: 'This account is already active. Please log in normally.',
      });
    }

    const isMatch = await user.validPassword(password);
    if (!isMatch) {
      return res.status(401).json({
        status: 'fail',
        message: 'Invalid email address or password.',
      });
    }

    // Check if 2-year retention has expired
    if (user.scheduled_permanent_deletion_at && new Date(user.scheduled_permanent_deletion_at) <= new Date()) {
      return res.status(410).json({
        status: 'fail',
        message: 'The 2-year retention and recovery window for this account has expired.',
      });
    }

    // Recover account
    user.is_deleted = false;
    user.deleted_at = null;
    user.scheduled_permanent_deletion_at = null;
    await user.save();

    const token = generateToken(user.id, user.role);

    res.cookie('askme_viewer_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
    });

    console.log(`[Account Recovery] Viewer account #${user.id} (${user.email}) recovered successfully.`);

    return res.status(200).json({
      status: 'success',
      message: 'Your account has been recovered successfully! Welcome back.',
      data: {
        token,
        user: user.toPublicJSON(),
      },
    });
  } catch (error) {
    console.error('RECOVER VIEWER ACCOUNT ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Save / Register Viewer FCM Push Notification Token
 * @route   POST /api/viewers/notification-token
 * @access  Private / Public
 */
const saveViewerFcmToken = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.body.userId;
    const { token: fcmToken, deviceInfo } = req.body;

    if (!fcmToken || typeof fcmToken !== 'string') {
      return res.status(400).json({
        status: 'fail',
        message: 'FCM Notification token is required.',
      });
    }

    if (!userId) {
      return res.status(400).json({
        status: 'fail',
        message: 'User ID is required to register FCM token.',
      });
    }

    const cleanToken = fcmToken.trim();
    const [tokenRecord, created] = await UserFcmToken.findOrCreate({
      where: { fcm_token: cleanToken },
      defaults: {
        user_id: userId,
        fcm_token: cleanToken,
        device_info: deviceInfo || 'Web Browser',
        is_active: true,
      },
    });

    if (!created) {
      await tokenRecord.update({
        user_id: userId,
        device_info: deviceInfo || tokenRecord.device_info,
        is_active: true,
      });
    }

    console.log(`[FCM] Viewer ${userId} FCM push token saved successfully.`);
    return res.status(200).json({
      status: 'success',
      message: 'Viewer FCM notification token saved successfully.',
      data: { id: tokenRecord.id, fcmToken: tokenRecord.fcm_token },
    });
  } catch (error) {
    console.error('SAVE VIEWER FCM TOKEN ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Get Viewer Notifications List
 * @route   GET /api/viewers/notifications
 * @access  Private
 */
const getViewerNotifications = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ status: 'fail', message: 'Unauthorized' });
    }

    const notifs = await Notification.findAll({
      where: { user_id: userId },
      order: [['created_at', 'DESC']],
      limit: 50,
      raw: true,
    });

    return res.status(200).json({
      status: 'success',
      data: {
        notifications: notifs.map(n => ({
          id: n.id,
          title: n.title,
          message: n.message,
          type: n.type,
          isRead: Boolean(n.is_read),
          createdAt: n.created_at,
          creatorId: n.creator_id,
        })),
      },
    });
  } catch (error) {
    console.error('GET VIEWER NOTIFICATIONS ERROR:', error);
    next(error);
  }
};

/**
 * @desc    Mark All Viewer Notifications as Read
 * @route   PUT /api/viewers/notifications/mark-read
 * @access  Private
 */
const markViewerNotificationsRead = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ status: 'fail', message: 'Unauthorized' });
    }

    await Notification.update(
      { is_read: true },
      { where: { user_id: userId } }
    );

    return res.status(200).json({
      status: 'success',
      message: 'All notifications marked as read.',
    });
  } catch (error) {
    console.error('MARK VIEWER NOTIFICATIONS READ ERROR:', error);
    next(error);
  }
};

module.exports = {
  registerViewer,
  loginViewer,
  googleAuthViewer,
  sendWhatsAppOtpViewer,
  sendSmsOtpViewer,
  verifyWhatsAppOtpViewer,
  sendEmailOtpViewer,
  verifyEmailOtpViewer,
  truecallerAuthViewer,
  getViewerProfile,
  updateViewerProfile,
  uploadViewerAvatar,
  removeViewerAvatar,
  checkUsernameAvailability,
  changeViewerPassword,
  deleteViewerAccount,
  recoverViewerAccount,
  getPublicLiveFeed,
  getCreatorPublicProfile,
  toggleFollowCreator,
  getFollowingCreators,
  getViewerQuestions,
  getPublicPastStreams,
  getPublicCategories,
  saveViewerFcmToken,
  getViewerNotifications,
  markViewerNotificationsRead,
};


