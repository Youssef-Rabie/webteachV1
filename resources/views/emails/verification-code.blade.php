<!DOCTYPE html>
<html>
  <body style="font-family: Arial, Helvetica, sans-serif; background: #f6f6f6; padding: 24px;">
    <div style="max-width: 480px; margin: 0 auto; background: #ffffff; border-radius: 12px; padding: 28px;">
      <h2 style="margin: 0 0 12px; color: #2c3e50;">Welcome to WebTeach</h2>
      <p style="color: #444; line-height: 1.6;">
        Hi {{ $name }}, use this code to verify your email address:
      </p>
      <div style="font-size: 34px; letter-spacing: 8px; font-weight: bold; color: #ffb247; text-align: center; padding: 18px 0;">
        {{ $code }}
      </div>
      <p style="color: #777; font-size: 13px; line-height: 1.6;">
        The code works for 15 minutes. If you didn't create a WebTeach account, ignore this email.
        CHECK YOUR SPAM FOLDER IF YOU DON'T SEE THE EMAIL IN YOUR INBOX.
      </p>
    </div>
  </body>
</html>
