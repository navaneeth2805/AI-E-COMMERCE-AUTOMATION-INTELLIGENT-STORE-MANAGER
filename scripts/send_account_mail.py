"""Send one server-generated account email over authenticated TLS SMTP."""
import json
import os
import smtplib
import ssl
import sys
from email.message import EmailMessage

data = json.load(sys.stdin)
message = EmailMessage()
message['To'] = data['to']
message['From'] = os.environ['SMTP_FROM']
message['Subject'] = data['subject']
message.set_content(data['message'])
context = ssl.create_default_context()
with smtplib.SMTP(os.environ['SMTP_HOST'], int(os.getenv('SMTP_PORT', '587')), timeout=12) as smtp:
    smtp.starttls(context=context)
    if os.getenv('SMTP_USER'):
        smtp.login(os.environ['SMTP_USER'], os.environ['SMTP_PASSWORD'])
    smtp.send_message(message)
