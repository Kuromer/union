# مصفوفة الأدوار والصلاحيات (RBAC Matrix — A2)

الرموز:
- `ALL` (✅): كل التيمات
- `OWN_TEAM` (🏠): تيم المستخدم فقط
- `MONITORED_TEAM` (🎯): التيم الذي يراقبه الـ HR
- `OWN` (👤): العناصر الخاصة بالمستخدم فقط
- `READ_ONLY_ALL` (👁): قراءة فقط للكل (نائب الرئيس — وأي تعديل عبر `ChangeRequest`)
- `NONE` (❌): ممنوع

| الصلاحية | PRESIDENT | VICE_PRESIDENT | CONSULTANT / HEAD | VICE | HR_MONITOR | HEAD_HR | MEMBER |
|---|---|---|---|---|---|---|---|
| `user.create / edit / freeze` | ALL | NONE (طلب) | NONE | NONE | NONE | NONE | NONE |
| `user.view` | ALL | READ_ONLY_ALL | OWN_TEAM | OWN_TEAM | MONITORED_TEAM | ALL | OWN_TEAM (اسم ودور) |
| `task.create / assign` | ALL | NONE (طلب) | OWN_TEAM | OWN_TEAM | NONE | OWN_TEAM (HR) | NONE |
| `task.edit / archive` | ALL | NONE (طلب) | OWN_TEAM | NONE | NONE | OWN_TEAM (HR) | NONE |
| `task.view` | ALL | READ_ONLY_ALL | OWN_TEAM | OWN_TEAM | MONITORED_TEAM | ALL | OWN |
| `task.review` | ALL | NONE | OWN_TEAM | NONE | NONE | OWN_TEAM (HR) | NONE |
| `task.submit` | NONE | NONE | OWN | OWN | OWN | OWN | OWN |
| `task.comment` | ALL | NONE | OWN_TEAM | OWN_TEAM | MONITORED_TEAM | ALL | OWN |
| `score.hr.write / view` | NONE | NONE | NONE | NONE | MONITORED_TEAM | ALL | NONE |
| `score.head.write` | NONE | NONE | OWN_TEAM | NONE | NONE | NONE | NONE |
| `score.head.view` | NONE | NONE | OWN | NONE | MONITORED_TEAM (مرسل) | ALL (مرسل) | NONE |
| `score.total.view` | ALL | READ_ONLY_ALL | NONE | NONE | NONE | ALL | NONE |
| `attendance.record` | NONE | NONE | NONE | NONE | MONITORED_TEAM | ALL | NONE |
| `attendance.view` | ALL | READ_ONLY_ALL | OWN_TEAM | NONE | MONITORED_TEAM | ALL | NONE |
| `meeting.create / minutes` | NONE | NONE | NONE | NONE | MONITORED_TEAM | ALL | NONE |
| `meeting.view` | ALL | READ_ONLY_ALL | OWN_TEAM | OWN_TEAM | MONITORED_TEAM | ALL | NONE |
| `event.create / edit` | ALL | NONE (طلب) | NONE | NONE | NONE | NONE | NONE |
| `event.items.manage` | ALL | NONE | OWN_TEAM | NONE | NONE | NONE | NONE |
| `event.view` | ALL | READ_ONLY_ALL | ALL | ALL | ALL | ALL | ALL |
| `announcement.create` | ALL | NONE | NONE | NONE | NONE | NONE | NONE |
| `announcement.view` | ALL | ALL | ALL (الموجّه) | ALL (الموجّه) | ALL (الموجّه) | ALL (الموجّه) | ALL (الموجّه) |
| `finance.view` | ALL | READ_ONLY_ALL | NONE | NONE | NONE | NONE | NONE |
| `finance.write` | ALL | NONE (طلب) | NONE | NONE | NONE | NONE | NONE |
| `partner.view` | ALL | ALL | ALL | ALL | ALL | ALL | ALL |
| `partner.contract.view` | ALL | NONE | NONE | NONE | NONE | NONE | NONE |
| `partner.edit` | ALL | NONE (طلب) | NONE | NONE | NONE | NONE | NONE |
| `audit.view` | ALL | NONE | NONE | NONE | NONE | NONE | NONE |
| `changerequest.create` | NONE | OWN | NONE | NONE | NONE | NONE | NONE |
| `changerequest.review` | ALL | NONE | NONE | NONE | NONE | NONE | NONE |
