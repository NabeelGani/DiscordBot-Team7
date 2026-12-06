# Project Instructions
You can find all project [instructions here](https://github.com/UWBothellStudents/CSS360Documents): https://github.com/UWBothellStudents/CSS360Documents

## Water reminders

`/water` sends recurring reminders in the server channel where the command was
used. Each reminder mentions the person who started it, and the confirmation and
reminders include a **Stop reminders** button.

If the bot is not installed in the server, `/water` offers an install link.
Reminders can only be sent in servers where the bot has been installed.

Reminder timers are kept in the bot process's memory. The process must stay
running for reminders to arrive, and restarting or suspending it clears active
reminders. Each person running their own copy needs to configure their own
Discord application credentials and keep that copy online.

## Baby name generator

Use `/baby` with a first letter from A to Z and a name style: boy, girl,
or gender-neutral. The command returns five randomized suggestions; run it
again to get another list.