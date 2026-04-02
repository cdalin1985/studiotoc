const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");

admin.initializeApp();

// 1. Trigger when a new challenge is issued
exports.onChallengeIssued = onDocumentCreated("challenges/{challengeId}", async (event) => {
  const challenge = event.data.data();
  if (!challenge) return;

  const targetUid = challenge.targetId;
  const challengerName = challenge.challengerName;

  // Get the target user's FCM token
  const userSnap = await admin.firestore().collection("users").doc(targetUid).get();
  if (!userSnap.exists) return;

  const fcmToken = userSnap.data().fcmToken;
  if (!fcmToken) return;

  const message = {
    notification: {
      title: "New Challenge!",
      body: `${challengerName} has challenged you to a race to ${challenge.race} in ${challenge.discipline}.`
    },
    token: fcmToken
  };

  try {
    await admin.messaging().send(message);
    console.log("Successfully sent challenge push notification");
  } catch (error) {
    console.error("Error sending push notification:", error);
  }
});

// 2. Trigger when a new chat message is sent
exports.onChatMessage = onDocumentCreated("challenges/{challengeId}/messages/{messageId}", async (event) => {
  const messageData = event.data.data();
  if (!messageData) return;

  const challengeId = event.params.challengeId;
  const senderId = messageData.senderId;
  
  // Fetch the challenge to find who should receive this
  const challengeSnap = await admin.firestore().collection("challenges").doc(challengeId).get();
  if (!challengeSnap.exists) return;

  const challenge = challengeSnap.data();
  // The receiver is whoever didn't send the message
  const receiverId = (challenge.challengerId === senderId) ? challenge.targetId : challenge.challengerId;

  const userSnap = await admin.firestore().collection("users").doc(receiverId).get();
  if (!userSnap.exists) return;

  const fcmToken = userSnap.data().fcmToken;
  if (!fcmToken) return;

  const message = {
    notification: {
      title: `Negotiation: ${messageData.senderName}`,
      body: messageData.text
    },
    token: fcmToken
  };

  try {
    await admin.messaging().send(message);
  } catch (error) {
    console.error("Error sending chat push notification:", error);
  }
});
