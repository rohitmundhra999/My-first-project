// Fill these in once (see SETUP.md). None of these values are secret: they only identify
// your Google sign-in client, your Firebase project and the Apps Script web app.
self.APP_CONFIG = {
  // Apps Script web app URL (Deploy > New deployment > Web app), ends with /exec
  // Bill reading only: uses the live app's AI (reads the file, writes nothing)
  AI_URL: 'https://script.google.com/macros/s/AKfycbwCJKnxhnFNs0I5WehaQcxLn2zZehPtC7WKD368lhAmGTgmQS7FhmZNY2UF3R-m02c/exec',
  API_URL: 'https://script.google.com/macros/s/AKfycbz9o074lU5OZC8DaJMWO8VrjXnoqy2BARSyvJa1mUGwWDZbFiUn6TFvzdz9HdsVmO7wJw/exec',

  // Google Cloud > APIs & Services > Credentials > OAuth client ID (Web application)
  GOOGLE_CLIENT_ID: '374454702532-p82hju1ee801n15j5pmk5r4lat1pd0tp.apps.googleusercontent.com',

  // Firebase console > Project settings > General > Your apps > Web app > SDK setup (Config)
  FIREBASE: null,   // test copy: no live data feed or notifications

  // Firebase console > Project settings > Cloud Messaging > Web Push certificates > Key pair
  VAPID_KEY: '',
};
