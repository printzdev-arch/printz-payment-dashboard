// Where the PrintZ backend lives. The app calls <API_BASE_URL>/auth/login, <API_BASE_URL>/attendance/me/today, and so on.
//
// Plain http works because app.json allows it, but passwords then travel unencrypted. Once the server has a domain name
// with an https certificate, change this to "https://your-domain/api/v1" and set "usesCleartextTraffic" to false in app.json.
export const API_BASE_URL = "http://139.59.61.79:5001/api/v1";
