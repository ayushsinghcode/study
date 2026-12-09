# StudyHub — Private Student Study Platform

A responsive, zero-build-step study platform built with **HTML, CSS, Vanilla JS (ES Modules)**, and **Supabase** (Auth, Postgres with RLS, and Storage). Ready to deploy directly to Vercel as a static site.

## Folder Structure

```text
.
├── index.html               # Login, Request Access & Pending Approval page
├── dashboard.html           # Student/Admin home (Continue Watching, Subjects, Latest Update)
├── subject.html             # Subject detail (Modules, module progress, lecture list)
├── lecture.html             # 16:9 Drive video player, Notes view/download, Prev/Next, Watch toggle
├── announcements.html       # All announcements (pinned + recent)
├── admin.html               # Admin Panel (Content, Announcements, Students & Progress)
├── vercel.json              # Enables clean URLs (/admin, /dashboard, /lecture, etc.)
├── .env.example             # Reference Supabase credentials
├── css/
│   └── styles.css           # Light & Dark mode, mobile bottom nav, collapsible sidebar
├── js/
│   ├── config.example.js    # Template configuration
│   ├── config.js            # Your Supabase URL & Anon Key
│   ├── supabase-client.js   # Supabase ESM client (+ secondary client for creating students)
│   ├── auth.js              # Session & role guards (admin / student / pending)
│   ├── drive.js             # Google Drive share URL validator & embed converter
│   ├── data.js              # Shared data fetchers & progress calculators
│   ├── ui.js                # Shared responsive shell, theme toggle, toasts, signed notes URLs
│   └── pages/
│       ├── login.js
│       ├── dashboard.js
│       ├── subject.js
│       ├── lecture.js
│       ├── announcements.js
│       └── admin.js
└── supabase/
    └── setup.sql            # Tables, triggers, RLS policies, and private 'notes' storage bucket
```

## Setup Instructions

### 1. Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a new project.
2. Open **SQL Editor** in the Supabase Dashboard, paste the entire contents of `supabase/setup.sql`, and click **Run**.
   - This creates `profiles`, `subjects`, `modules`, `lectures`, `announcements`, and `lecture_progress`.
   - Enables **Row Level Security (RLS)** so approved students can only read content and manage their own `lecture_progress`.
   - Creates the private `notes` Storage bucket with admin-only upload and approved-user read policies.
3. *(Recommended for private groups)* In **Authentication → Providers → Email**, turn **off** "Confirm email" if you want admin-created students to log in immediately with their temporary password.

### 2. Configure the Web App
1. In Supabase **Settings → API**, copy your **Project URL** and **anon public key**.
2. Open `js/config.js` and replace `YOUR_PROJECT_REF` and `YOUR_SUPABASE_ANON_KEY`:
   ```js
   window.STUDYHUB_CONFIG = {
     SUPABASE_URL: 'https://your-project-ref.supabase.co',
     SUPABASE_ANON_KEY: 'your-anon-key',
     APP_NAME: 'StudyHub'
   };
   ```
   *(Note: The Supabase `anon` key is safe to ship in client-side JS because access is enforced by Postgres Row Level Security.)*

### 3. Run Locally & Create Your First Admin
1. Serve the folder over HTTP (ES modules require an HTTP server, not `file://`):
   ```bash
   python -m http.server 8000
   ```
2. Open `http://localhost:8000`, switch to **Request Access**, and sign up with your admin email and password.
3. In Supabase **SQL Editor**, promote yourself to admin:
   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'your-admin-email@example.com';
   ```
4. Refresh the app — you now have full access to `/admin` (`admin.html`).

### 4. Google Drive Video Sharing Tip
For students to view embedded Drive videos, set each video's Google Drive sharing setting to **"Anyone with the link → Viewer"** (or share directly with your students' Google accounts). Paste any Drive file share URL into the Admin Panel and it will automatically validate and convert it to `https://drive.google.com/file/d/FILE_ID/preview`.

### 5. Deploy to Vercel
1. Push this folder to a GitHub/GitLab/Bitbucket repository (or install Vercel CLI).
2. Import the repository in [vercel.com](https://vercel.com).
3. Leave **Framework Preset** as **Other** and **Build Command** empty (static site).
4. Click **Deploy**. `vercel.json` automatically enables clean routes like `/dashboard`, `/admin`, `/announcements`, `/subject`, and `/lecture`.

### 6. Phone App (Installable PWA + Optional `.apk`)
- **Built-in WebAPK / PWA:** Once deployed on HTTPS (Vercel), `manifest.webmanifest` and `sw.js` let Android Chrome install StudyHub directly as a standalone app when students tap **📲 App** / **Download App** in the phone UI.
- **Want a direct `.apk` file?** After deploying to Vercel, paste your `https://<your-app>.vercel.app` URL into [pwabuilder.com](https://www.pwabuilder.com) → **Package for Stores → Android** to generate a signed `.apk`, host the `.apk` (e.g. in `/downloads/studyhub.apk` or GitHub Releases), and set `APK_URL` in `js/config.js`. The phone button will then download the `.apk` directly.
