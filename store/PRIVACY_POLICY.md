# Privacy Policy for Villy UI

**Effective Date:** December 1, 2026

Thank you for using **Villy UI** ("the App"). Your privacy is important to us. This Privacy Policy explains what data Villy UI accesses, how it is stored, and how it is used.

## 1. Data Stored Locally on Your Device
Villy UI stores all application preferences and user-selected content **locally on your Windows device** inside your local AppData folder (`%APPDATA%\Villy UI\lumina-app-data`):
- **Appearance & Widget Settings:** Colors, opacity, layout positions, user display name (optional), and startup preferences.
- **Wallpapers:** Image and video files you import into the Wallpaper Manager stay strictly on your local disk.
- **Gemini API Key (Optional):** If you choose to enter a Google Gemini API key for the Villy AI Chat feature, it is saved locally in your configuration file on your device and is never transmitted to our servers.

We do **not** operate any backend server, and we do **not** collect, sell, or share your personal data, telemetry, or analytics.

## 2. Third-Party Services (Google Gemini API)
- Villy UI's AI Chat feature is optional and disabled until you provide your own Google Gemini API key and submit a prompt.
- When you send a message in Villy AI Chat, your prompt text is sent directly from your device to Google's Gemini API (`generativelanguage.googleapis.com`) using your API key, subject to [Google's Privacy Policy](https://policies.google.com/privacy).

## 3. Windows System Permissions & Features
Villy UI interacts locally with Windows APIs solely to provide its desktop customization features:
- **Media & System Controls:** Reads active Windows media session metadata (track title, artist, album art) and adjusts volume, brightness, Wi-Fi, Bluetooth, or Night Light only when you interact with those controls.
- **Screen-Sharing Protection:** The Dynamic Notch uses Windows' native content protection flag (`WDA_EXCLUDEFROMCAPTURE`) so it stays hidden during screen sharing and recordings.
- **Wallpaper Auto-Pause:** Checks foreground window coverage locally to pause live video wallpapers when your desktop is covered.

## 4. Children's Privacy
Villy UI does not knowingly collect any personal information from anyone, including children under 13.

## 5. Contact
If you have questions about this Privacy Policy, contact: **[YOUR_SUPPORT_EMAIL]**
