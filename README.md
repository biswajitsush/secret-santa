# Office Secret Santa

A Secret Santa app any employee can use. People sign in with their mobile number and a one-time code, join an exchange by link or QR code, and the organizer draws names fairly.

## What it does

- **Mobile number login with OTP.** No passwords. Codes expire after 5 minutes, with limits on retries.
- **Organizer setup.** Name, company, office or team, budget, last day to join, exchange day.
- **Join by link or QR code**, with optional organizer approval for each person.
- **Fair draw.** Nobody gets themselves. Add "never pair" rules (a manager and their report, a couple). Optionally avoid repeating last year's pairs. The organizer can draw again before confirming, and does not see the pairs.
- **Wishlists** with sizes, favourite brands, food and diet notes, and "please avoid" notes.
- **Anonymous chat** between each Santa and their giftee, for questions and hints.
- **Gift tracker.** Santas mark gifts as bought or delivered; the organizer sees progress per giftee, never who the Santa is.
- **Reminders by SMS or WhatsApp** a day before the joining deadline and the exchange, plus a "send reminder now" button.
- **Big reveal screen** for the meeting room TV, one pair at a time (space bar to advance).
- **Many offices and teams**, grouped by company on the home screen.
- **Festive look** with snowfall and Santa, elf, reindeer, snowman, penguin and gingerbread avatars. Works on phones, light and dark mode.

## Try it on your computer

1. Install Node.js 18 or newer from https://nodejs.org.
2. Double-click `start-mac.command` (Mac) or `start-windows.bat` (Windows), or run `node server.js`.
3. Open http://localhost:3000.

Without an SMS service the app runs in **demo mode**: the login code is shown on screen and reminders are listed in the Organizer tab instead of being sent. To try it with several people, open a private browser window for each person and use different numbers.

Data is saved in `data.json` next to `server.js`. Running locally needs no `npm install`.

## Put it online for free (Render + Neon)

1. **Free database:** sign up at neon.tech (no card needed), create a project, and copy its connection string (starts with `postgresql://`).
2. **Free hosting:** on render.com choose **New > Blueprint** and pick this repository. Render reads `render.yaml`.
3. When asked, set `DATABASE_URL` to the Neon connection string. Leave the Twilio fields empty for demo mode.
4. After it is live, set `BASE_URL` to your Render address (for example `https://office-secret-santa.onrender.com`) under **Environment**.

Free Render apps sleep after a quiet spell; the first visit then takes about 30 seconds. Data is safe in the database.

To send real texts later, add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM` (and optionally `TWILIO_WHATSAPP_FROM`). In India, SMS to Indian numbers needs DLT registration of the sender and message template.

Without `DATABASE_URL` the app keeps data in `data.json` next to `server.js`.

## Privacy notes

- The server never sends a Santa's identity to their giftee or to the organizer until the organizer starts the reveal.
- Phone numbers are masked in the organizer's message log.
- Login codes are stored only as hashes.
