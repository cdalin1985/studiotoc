importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js');

const firebaseConfig = {
  projectId: "gen-lang-client-0395742752",
  appId: "1:680207137251:web:92661cc65f3f12471b88d6",
  apiKey: "AIzaSyAu4Hzk2NTjU59zz4IIoeCcr99AY1x790A",
  authDomain: "gen-lang-client-0395742752.firebaseapp.com",
  messagingSenderId: "680207137251",
  storageBucket: "gen-lang-client-0395742752.firebasestorage.app",
};

firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message ', payload);
  const notificationTitle = payload.notification.title;
  const notificationOptions = {
    body: payload.notification.body,
    icon: '/pwa-192x192.png'
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});
