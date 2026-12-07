
# Group 7 STRIDE Security Analysis

![Threat tree](ThreatTree3.jpg)

## Spoofing (Pretending to Be Someone Else)

| Threat | Mitigation |
|---|---|
| An attacker sends a forged request to the interactions endpoint, claiming it came from Discord (Impersonating Discord). | Middleware checks Discord’s signature before dispatching the request. |
| Someone obtains the bot token and makes Discord API requests as the bot. | .env is gitignored. Keep secrets out of source control, restrict access to deployment secrets, and rotate a token if exposed. |
| Someone attempts to impersonate the bot in order to gain access to servers. | Make sure there is a clear way that servers can get the correct bot link, possibly by making an official website through which they can add it. |

## Tampering (Changing Data or Behavior)

| Threat | Mitigation |
|---|---|
| A /format submission can include prompt-injection text intended to influence Claude’s response. | The system instructions are separate from submitted notes, and the formatter gives Claude no tools. Still treat the model’s output as untrusted; don’t rely on the prompt as a security boundary. |
| A compromised or malicious dependency changes the bot’s behavior. | Keep and review the lockfile, use npm ci for repeatable installs, and check dependency updates for known issues. |
| Someone with access to the bot host changes or deletes its logs. | Restrict log access and, if auditability is required, send logs to a separately controlled, append-only destination. |
| An unauthorized user gains access to the bot's codebase through an unlocked laptop and changes its behavior. | Remind developers to log out of GitHub and set up protections on their computers such as an account timeout. |

## Repudiation (Denying That You Did Something)

| Threat | Mitigation |
|---|---|
| A user denies running a command, but there is no record identifying the interaction. | Add structured audit logs for command name, user ID, timestamp, and outcome. Avoid logging submitted notes, credentials, or interaction tokens. |
| A server denies adding the bot, and there is no record kept to prove they used the bot. | Add structured logs gathering basic information about each server that uses the bot, such as server name and server ID. |
| A user denies reporting a bug or submitting feedback through the bot, and there is no record of who submitted it. | Log the user's Discord ID, submission timestamp, and feedback outcome to maintain an audit trail. |

## Information Disclosure (Leaking Private Data)

| Threat | Mitigation |
|---|---|
| Someone with access to the host or its secrets can obtain configured credentials, such as the Discord token or Anthropic API key. | Keep credentials in protected environment secrets, limit who can access them, and rotate any that may have been exposed. |
| A user submits private notes to /format; the bot sends them to Anthropic and posts the formatted result publicly in the channel. | Tell users that notes are sent to Anthropic. Make the response ephemeral or warn users not to submit sensitive notes. Do not log note contents. Make sure only the person entering the command sees the reformatted notes in the text field. |
| A Mafia role or Detective result is accidentally shown in the public channel. | Role reveals and Detective results should use ephemeral replies. |
| An error message accidentally exposes private information such as file paths or sensitive API data in a public channel. | Show simple error messages to users. Keep private information hidden and store detailed errors securely. |

## Denial of Service (Making the Bot Unavailable)

| Threat | Mitigation |
|---|---|
| A stolen bot token is used to make excessive Discord API requests as the bot. | Protect and rotate the token, restrict bot permissions, and monitor for unusual API activity. |
| A user starts many water reminders or abandoned games, consuming memory or causing repeated messages. | Limit active reminders and games per user or channel, and expire abandoned state. |
| Repeated /format requests consume Claude API quota or cost. | The modal limits notes to 4,000 characters. Also add per-user and global rate limits, concurrency limits, and provider spending alerts. |

## Elevation of Privilege (Gaining More Access Than Allowed)

| Threat | Mitigation |
|---|---|
| A non-host starts a Mafia game or resolves a night or vote. | The server checks the host’s user ID for those actions. |
| An eliminated player or a player without the required role takes a Mafia action or votes. | The server checks phase, alive status, and role before accepting actions. |
| A non-owner cancels another user's water reminders. | The cancel handler checks that the clicking user started the reminder. |
| A user triggers bot actions that use permissions the user does not have, or the bot is installed with broader permissions than needed. | Review each command’s bot permissions and request only what it requires. Keep authorization checks server-side for any privileged action; do not rely on button visibility alone. |
