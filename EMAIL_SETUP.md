# 📧 Email Setup Guide for Rolling Stars

## Overview
Your Rolling Stars hotel booking system now has a complete email contact system! Visitors can send messages from the contact form, which will be delivered directly to your business email and stored in your system for management.

---

## 📋 What You Need

1. **Gmail Account** (or other email provider)
2. **App Password** (for Gmail security)
3. **Environment Variables** (to store your email password securely)

---

## 🔧 Setup Instructions

### **Step 1: Get Your Gmail App Password**

#### For Gmail:

1. Go to [Google Account](https://myaccount.google.com/)
2. Click **Security** in the left sidebar
3. Scroll down to **App passwords** (you must have 2-Step Verification enabled)
4. If you don't see "App passwords":
   - Enable **2-Step Verification** first:
     - Go to Security > 2-Step Verification
     - Follow the steps to enable it
     - Then come back to generate App password
5. Select **Mail** and **Windows Computer** (or your device)
6. Google will generate a 16-character password
7. **Copy this password** - you'll need it next

### **Step 2: Set Environment Variable**

#### On Windows (Command Prompt or PowerShell):

**Option A: Set temporary (current session only):**
```powershell
$env:EMAIL_PASSWORD="your-16-char-app-password"
```

**Option B: Set permanently (for all future sessions):**
```powershell
[Environment]::SetEnvironmentVariable("EMAIL_PASSWORD", "your-16-char-app-password", [EnvironmentVariableTarget]::User)
```

Then restart your terminal/PowerShell.

**Option C: Create a `.env` file (recommended for development):**

1. Copy `.env.example` to `.env` in the project root.
2. Set `EMAIL_USER` to your SMTP account and `EMAIL_PASSWORD` to your provider password or app password. Keep the populated `.env` private; it is ignored by Git.
3. The application already loads `.env` through `dotenv` in `server.js`. No extra package install or code change is needed.

### **Step 3: Verify Email Configuration**

When you start the server, you should see:
```
✅ Email service is ready
```

If you see an error:
```
⚠️ Email configuration issue: OAuth2 login unavailable
```

This means the EMAIL_PASSWORD isn't set correctly. Check:
- [ ] Gmail App Password is correct (16 characters)
- [ ] Environment variable is set properly
- [ ] Gmail account has 2-Step Verification enabled
- [ ] No typos in the password

---

## 🎯 How It Works

### **User Flow:**

1. **Visitor fills contact form**
   - Name
   - Email
   - Message

2. **Sends message** → Backend validates → Stores in `messages.json`

3. **Email sent to your business email** with:
   - Visitor's name
   - Visitor's email (clickable to reply)
   - Message content
   - Timestamp

4. **You receive email** and can reply directly

5. **Message stored locally** in `messages.json` for record keeping

---

## 📨 What You'll Receive

### Email Format:
```
Subject: 📩 New Contact Message from [Visitor Name]

From: John Smith
Email: john.smith@example.com
Received: April 11, 2026 at 2:30 PM

Message:
"I'm interested in booking a suite for next month. Could you provide more information about your amenities and pricing?"

---
Reply to: john.smith@example.com
```

---

## 💾 Message Storage

### **Location:** `messages.json`

Each message includes:
- Unique ID
- Name & Email
- Full message text
- Timestamp
- Read status (if you implement admin panel)
- Reply status (track if you've responded)

**Example:**
```json
[
  {
    "id": 1,
    "name": "John Smith",
    "email": "john@example.com",
    "message": "Beautiful place! When can I book?",
    "timestamp": "2026-04-11T14:30:00.000Z",
    "read": false,
    "replied": false
  }
]
```

---

## 📱 API Endpoints

### **Submit Contact Form**
```
POST /api/contact
Content-Type: application/json

{
  "name": "John Smith",
  "email": "john@example.com",
  "message": "Your message here"
}

Response:
{
  "success": true,
  "message": "Your message has been sent successfully!",
  "messageId": 1
}
```

### **Get All Messages** (for future admin panel)
```
GET /api/messages

Response:
[
  {
    "id": 1,
    "name": "John Smith",
    "email": "john@example.com",
    "message": "...",
    "timestamp": "2026-04-11T14:30:00.000Z",
    "read": false,
    "replied": false
  }
]
```

---

## ✅ Validation Rules

The contact form validates:

- ✓ **Name** - Required, any length
- ✓ **Email** - Required, valid format (user@domain.com)
- ✓ **Message** - Required, minimum 10 characters

If validation fails, user gets:
```
"Invalid email address"
"Message must be at least 10 characters long"
"Missing required fields"
```

---

## 🔒 Security Features

- ✅ Email password stored securely (not in code)
- ✅ HTML escaping to prevent injection attacks
- ✅ Email validation (basic format check)
- ✅ Message length validation
- ✅ CORS enabled for safe requests
- ✅ All inputs sanitized before sending emails

---

## 🌐 Email Providers

Currently configured for **Gmail**, but can work with other providers:

### For Outlook/Office 365:
```javascript
const transporter = nodemailer.createTransport({
  service: "outlook",
  auth: {
    user: "your-email@outlook.com",
    pass: "your-app-password"
  }
});
```

### For SendGrid:
```javascript
const transporter = nodemailer.createTransport({
  host: "smtp.sendgrid.net",
  port: 587,
  auth: {
    user: "apikey",
    pass: "your-sendgrid-api-key"
  }
});
```

---

## 🕐 Troubleshooting

### Problem: "Email service is ready" but emails not sending

**Solution:**
- Check Gmail account security settings
- Ensure 2-Step Verification is ON
- Re-generate the App Password
- Try resetting the environment variable

### Problem: "OAuth2 login unavailable"

**Solution:**
- Enable "Less secure app access" (if not using App Password)
- OR use App Password instead
- Ensure BUSINESS_EMAIL matches the Gmail account

### Problem: Email appears in Spam

**Solution:**
- Add your email to contacts in Gmail
- Create a filter to mark as "Not Spam"
- Check SPF/DKIM records (for production)

### Problem: "Cannot read property 'sendMail' of undefined"

**Solution:**
- Restart the server after setting environment variable
- Verify nodemailer is installed: `npm install nodemailer`
- Check that transporter is initialized correctly

---

## 📝 Testing the Setup

1. **Start the server:**
```bash
npm start
```

2. **Open the website:**
```
http://localhost:3000
```

3. **Scroll to Contact section**

4. **Fill and submit the form:**
   - Name: Your Name
   - Email: your-email@example.com
   - Message: This is a test message

5. **Check:**
   - [ ] Success message appears
   - [ ] Email arrives in your inbox
   - [ ] Message stored in `messages.json`

---

## 🚀 Next Steps (Optional Enhancements)

1. **Admin Dashboard** - View all messages with timestamps
2. **Reply System** - Send replies directly from dashboard
3. **Email Notifications** - Get alerted when new message arrives
4. **SMS Alerts** - Text you when important messages come in
5. **Auto-responder** - Send automatic "thanks for contacting us" email
6. **Analytics** - Track inquiry trends and patterns
7. **Database** - Store messages in database instead of JSON
8. **Message Search** - Search/filter messages by date, name, etc.

---

## 📞 Business Contact Info

**Currently in `index.html`:**
```
Rolling Stars Cottages & Lounge
Phone: +(256) 709596556
Email: rollingstars33@gmail.com
Address: War, Zombo District, Uganda
```

Update these in the HTML to match your actual business details.

---

## ⚙️ Production Deployment

When deploying to production:

1. **Never hardcode emails/passwords** in files
2. **Use environment variables** on your hosting platform
3. **For Heroku:**
   ```bash
   heroku config:set EMAIL_PASSWORD="your-app-password"
   ```
4. **For Vercel:**
   - Add to Environment Variables in settings
5. **For AWS:**
   - Use AWS Secrets Manager
6. **Use SES** (Simple Email Service) for high volume

---

## 📊 Message Statistics

Once you have messages, you can track:
- Total inquiries received
- Response time to emails
- Inquiry conversion to bookings
- Most asked questions
- Peak inquiry times

---

## 🎓 Learning Resources

- [Nodemailer Documentation](https://nodemailer.com/)
- [Gmail App Passwords](https://support.google.com/accounts/answer/185833)
- [Email Best Practices](https://mailchimp.com/resources/email-marketing-basics/)
- [SMTP Protocol](https://en.wikipedia.org/wiki/Simple_Mail_Transfer_Protocol)

---

## 💡 Tips

- ✅ Respond to inquiries within 24 hours
- ✅ Set up a dedicated email for hotel inquiries
- ✅ Create email templates for common responses
- ✅ Archive old messages regularly
- ✅ Monitor spam folder for legitimate emails
- ✅ Use contact info in social media profiles
- ✅ Share contact form link on booking confirmation

---

**Questions?** Check the troubleshooting section or review the code comments in `server.js`.

Enjoy your new email contact system! 🎉

