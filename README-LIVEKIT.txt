تحويل صفحة الميتينج من Twilio لـ LiveKit
=========================================

الملفات اللي اتغيرت (انسخها فوق مشروعك):

1. app/Http/Controllers/Api/LiveKitController.php   (جديد)
2. config/services.php                              (ضفت بلوك livekit)
3. routes/web.php                                   (ضفت راوتين livekit)
4. public/meetingroom/index.html                    (بدلت سكريبت Twilio بسكريبت LiveKit + الشيم)
5. public/meetingroom/livekit-shim.js               (جديد)
6. public/meetingroom/script.js                     (3 سطور بس)
7. .env.example                                     (ضفت متغيرات LiveKit)


خطوات التشغيل
-------------

1) ضيف في .env:

LIVEKIT_URL=wss://webteach-ap7nl97n.livekit.cloud
LIVEKIT_API_KEY=API7aq52RDxcWVo
LIVEKIT_API_SECRET=(السر بتاعك)

2) من الترمينال:

php artisan config:clear
php artisan route:clear

3) شغل السيرفر وجرب من الموبايل على لينك الـ https.


إيه اللي اتغير فعليا في الكود؟
--------------------------------

- الكونترولر: بدل ما كان بيطلع توكن Twilio، بقى بيطلع JWT لـ LiveKit.
  نفس الحماية بالظبط: لازم المستخدم يكون صاحب الكورس أو طالب مسجل فيه،
  والـ identity بتتبني على السيرفر (اسم||ايميل) فمحدش يقدر يدخل باسم حد تاني.
  الـ JWT مكتوب بإيدنا بـ hash_hmac، مش محتاج أي باكدج زيادة.

- صفحة الميتينج: بدل ما نعيد كتابة 300 سطر، عملت ملف livekit-shim.js
  بيعمل object اسمه Twilio فيه connect و createLocalVideoTrack،
  بس جوّه بيتكلم LiveKit. فكل الكود القديم (المشاركين، الشير، الكاميرا،
  الإيموشن) شغال زي ما هو من غير أي تغيير.

- script.js اتغير في 3 حاجات بس:
  * مسار التوكن: twilio/token.php -> livekit/token.php
  * مسار الإنهاء: twilio/end.php -> livekit/end.php
  * سطر واحد بياخد الـ url من السيرفر ويحطه في window.__LK_URL

- الفرق الأساسي بين الاتنين: Twilio كان بيدي توكن ومعاه اسم الروم،
  LiveKit بيدي توكن + عنوان السيرفر (wss://...)، فالسيرفر بقى بيرجع الاتنين مع بعض.
