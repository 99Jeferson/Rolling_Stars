# 🚀 Quick Start - Email Setup (5 Minutes)

## TL;DR Setup

### Step 1: Get Gmail App Password (2 minutes)
1. Go to https://myaccount.google.com/
2. Click **Security** (left menu)
3. Enable **2-Step Verification** (if not already done)
4. Go to **App passwords**
5. Select: Mail + Windows Computer
6. Copy the 16-character password ✅

### Step 2: Set Environment Variable (1 minute)

**Windows PowerShell:**
```powershell
$env:EMAIL_PASSWORD="your-16-char-password-here"
```

**Windows Command Prompt:**
```cmd
set EMAIL_PASSWORD=your-16-char-password-here
```

### Step 3: Start Server (1 minute)
```bash
npm start
```

Look for this message:
```
✅ Email service is ready
```

### Step 4: Test It (1 minute)
1. Go to http://localhost:3000
2. Scroll to **Contact & Location**
3. Fill the Quick Message form
4. Click **Send**
5. Check your inbox! ✅

---

## What Gets Sent?

When someone submits the contact form:

📧 **You receive:** Email to `rollingstars33@gmail.com` with:
- Visitor's name & email
- Their message
- Timestamp
- Reply-to link

💾 **Stored locally:** Message saved in `messages.json` for your records

---

## Common Issues

| Problem | Solution |
|---------|----------|
| "Email service is ready" but no emails | Restart server after setting password |
| Message about OAuth2 | Enable 2-Step Verification on Gmail first |
| Can't find App passwords | Make sure 2-Step Verification is ON |
| Emails go to Spam | Check Gmail filters, mark as "Not Spam" |

---

## File Reference

- 📝 **index.html** - Contact form
- 🔧 **server.js** - Email endpoint (`/api/contact`)
- 📨 **messages.json** - Stores all messages
- 💬 **script.js** - Form submission handler
- 📖 **EMAIL_SETUP.md** - Full guide

---

## Admin Info

**View all messages:**
```
GET http://localhost:3000/api/messages
```

**Current business email:**
```
rollingstars33@gmail.com
```

---

## That's It! 🎉

Your email system is now live. Visitors can contact you from your website!

Check out `EMAIL_SETUP.md` for the complete guide.

