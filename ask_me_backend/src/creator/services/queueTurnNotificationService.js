const { Op } = require("sequelize");
const models = require("../../models");
const Donation = models.Donation || require("../../models/DonationModel");
const DonationSession = models.DonationSession || require("../../models/DonationSessionModels");
const CreatorsModel = models.CreatorsModel || models.Creator || require("../../models/CreatorsModel");
const User = models.User || require("../../models/userModel");
const Notification = models.Notification || require("../../models/NotificationModel");
const { getIO } = require("../../config/socket");
const { sendViewerQueueTurnPushNotification } = require("../../admin/services/fcmService");
const { sendQueueTurnAlertEmailAsync } = require("../../services/emailService");

/**
 * Sort pending paid questions identically to the Live Question Queue:
 * VIP questions first, then earliest paid_at / createdAt / id (FIFO).
 */
const sortPendingQueue = (donations = []) => {
  return [...donations].sort((a, b) => {
    const aVip = a.is_vip ? 1 : 0;
    const bVip = b.is_vip ? 1 : 0;
    if (bVip !== aVip) return bVip - aVip;

    const aTime = new Date(a.paid_at || a.createdAt || a.created_at || 0).getTime();
    const bTime = new Date(b.paid_at || b.createdAt || b.created_at || 0).getTime();
    if (aTime !== bTime) return aTime - bTime;

    return Number(a.id || 0) - Number(b.id || 0);
  });
};

/**
 * Notify the viewer whose question is at position #3 (or entered at <= #3)
 * via FCM Push Notification, In-App Notification, and Email — once per donation.
 */
const notifyUpcomingQueueViewer = async (sessionId, creatorId) => {
  if (!sessionId || !creatorId) return { notifiedCount: 0 };

  const pendingDonations = await Donation.findAll({
    where: {
      session_id: sessionId,
      creator_id: creatorId,
      payment_status: "success",
      [Op.or]: [
        { status: "pending" },
        { status: null },
      ],
    },
  });

  if (!pendingDonations || pendingDonations.length === 0) {
    return { notifiedCount: 0 };
  }

  const orderedQueue = sortPendingQueue(pendingDonations);
  const topThree = orderedQueue.slice(0, 3);

  // Target index 2 (#3 in queue) primarily, and also any <= #3 item that hasn't been notified yet
  // (for example when total queue length is <= 3).
  const candidates = topThree
    .map((item, idx) => ({ item, queuePosition: idx + 1 }))
    .filter(({ item }) => !item.queue_turn_notified_at);

  if (candidates.length === 0) {
    return { notifiedCount: 0 };
  }

  const [creatorRecord, sessionRecord] = await Promise.all([
    CreatorsModel.findByPk(creatorId, { attributes: ["id", "full_name", "username"] }).catch(() => null),
    DonationSession.findByPk(sessionId, { attributes: ["id", "title", "session_code"] }).catch(() => null),
  ]);

  const creatorName = creatorRecord?.full_name || creatorRecord?.username || "Creator";
  const sessionTitle = sessionRecord?.title || "Live Stream";
  let notifiedCount = 0;

  for (const { item, queuePosition } of candidates) {
    // Atomic claim prevents duplicate notifications under concurrent queue updates
    const [updatedCount] = await Donation.update(
      { queue_turn_notified_at: new Date() },
      {
        where: {
          id: item.id,
          queue_turn_notified_at: null,
        },
      }
    );

    if (updatedCount === 0) continue;
    notifiedCount++;

    const viewerUserId = item.viewer_id || null;
    const viewerUser = viewerUserId
      ? await User.findByPk(viewerUserId, { attributes: ["id", "name", "email"] }).catch(() => null)
      : null;

    const viewerName = item.anonymous
      ? "Supporter"
      : item.viewer_name || viewerUser?.name || "Viewer";
    const viewerEmail = item.viewer_email || viewerUser?.email || null;

    const notifTitle = `Your Question Is Up Next! (#${queuePosition} in Queue)`;
    const notifBody = `Your question for ${creatorName} is at #${queuePosition} in "${sessionTitle}" and will be answered soon!`;

    // 1. In-App Notification + Socket.IO user room
    if (viewerUserId && Notification) {
      Notification.create({
        user_id: viewerUserId,
        creator_id: creatorId,
        session_id: sessionId,
        type: "queue_turn_upcoming",
        title: notifTitle,
        message: notifBody,
        is_read: false,
      })
        .then((notifRecord) => {
          try {
            const io = getIO();
            if (io) {
              io.to(`user_${viewerUserId}`).emit("new_notification", {
                id: notifRecord.id,
                type: notifRecord.type,
                title: notifRecord.title,
                message: notifRecord.message,
                is_read: false,
                created_at: notifRecord.created_at,
              });
            }
          } catch (e) { }
        })
        .catch((err) => console.warn("[QueueTurnNotification] In-app notif error:", err.message));
    }

    // 2. FCM Push Notification
    if (viewerUserId) {
      sendViewerQueueTurnPushNotification({
        viewerUserId,
        title: notifTitle,
        body: notifBody,
        data: {
          type: "queue_turn_upcoming",
          sessionId: String(sessionId),
          creatorId: String(creatorId),
          donationId: String(item.id),
          queuePosition: String(queuePosition),
          url: "/viewers/live-sessions",
        },
      }).catch((err) => console.warn("[QueueTurnNotification] FCM push error:", err.message));
    }

    // 3. Email Notification
    if (viewerEmail) {
      sendQueueTurnAlertEmailAsync({
        email: viewerEmail,
        viewerName,
        creatorName,
        sessionTitle,
        queuePosition,
        questionMessage: item.message || "",
      }).catch((err) => console.warn("[QueueTurnNotification] Email error:", err.message));
    }
  }

  return { notifiedCount };
};

module.exports = {
  sortPendingQueue,
  notifyUpcomingQueueViewer,
};
