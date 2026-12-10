# DiscordBot Team 7

## Overview

DiscordBot Team 7 is a Discord application project that provides useful, playful, and
social slash commands from a single Node.js service. Users can play games,
generate study material, create baby name suggestions, format notes, receive
water reminders, and interact with buttons, menus, and modal forms.

The bot uses Discord's interactions endpoint model: Discord sends an HTTP
request for each command or component interaction, and the application verifies
the request before returning a response.

## Features

- **Water reminders** — Schedule recurring reminders in a server channel and
  stop them with a button. The bot also provides an installation link when it
  is not installed in the current server.
- **Baby name generator** — Generate five random suggestions by first letter
  and boy, girl, or gender-neutral style.
- **Flashcards** — Generate a five-question multiple-choice quiz from a topic
  using facts retrieved from Wikipedia.
- **Chess** — Start a game against the computer, submit moves in algebraic
  notation, and resign at any time.
- **Mafia** — Host a multiplayer game for 4–25 players with Mafia, Doctor,
  Detective, and Villager roles, night actions, and day votes.
- **Roulette** — Create a multiplayer seven-chamber roulette game with
  configurable players and game modes.
- **Rock-paper-scissors challenge** — Challenge another user to an expanded
  game with buttons and a selection menu.
- **Note formatting** — Submit unstructured notes through a modal and receive
  a formatted response.
- **Interactive examples** — Demonstrate Discord buttons, select menus,
  modals, and simple responses.
- **Utility commands** — Include friendly messages, jokes, fun facts, and
  frog-themed responses.

> Game and reminder state is stored in memory. Restarting the bot clears active
> games and reminders.

## Technologies

- **Language:** JavaScript (ES modules)
- **Runtime:** Node.js 18 or newer
- **Web server:** Express
- **Discord integration:** Discord Interactions, Discord Application Commands,
  and the Discord API v10
- **External API:** Wikipedia API
- **Configuration:** dotenv
- **Testing:** Node.js built-in test runner and fast-check
- **Development:** nodemon
- **Package manager:** npm

## Architecture

```text
Discord
  |
  | HTTPS interaction requests
  v
modular-architecture/app.js
  |-- verifies Discord request signatures
  |-- routes commands, components, and modal submissions
  |
  +-- modular-architecture/command-handler.js
  |     +-- commands/*.js
  |
  +-- modular-architecture/component-handler.js
  |     +-- commands/*.js
  |
  +-- modular-architecture/modal-handler.js
        +-- commands/*.js

commands/
  |-- feature implementations and Discord command schemas
  `-- focused unit and integration tests

utils.js
  |-- Discord API requests
  |-- command registration
  `-- shared helpers
```

The application separates HTTP and interaction routing from feature logic.
`commands.js` lists the commands registered with Discord, while the handlers
dispatch interactions to the matching module. Each command module owns its
schema, response logic, and any in-memory state.

The original prototype is preserved in [`orig/`](orig/) for reference.

## Installation

### Prerequisites

- Node.js 18 or newer
- npm
- A Discord application and bot
- A publicly accessible HTTPS URL for Discord interaction callbacks

### 1. Clone and install

```bash
git clone https://github.com/NabeelGani/DiscordBot-Team7.git
cd DiscordBot-Team7
npm install
```

### 2. Configure the Discord application

Create a Discord application in the
[Discord Developer Portal](https://discord.com/developers/applications), then
add a bot to it.

Copy the sample environment file:

```bash
cp .env.sample .env
```

Set these values in `.env`:

```dotenv
DISCORD_APPLICATION_ID=<your application ID>
DISCORD_TOKEN=<your bot token>
PUBLIC_KEY=<your application's public key>
```

Never commit `.env` or share your bot token.

### 3. Expose the local server

Start the application:

```bash
npm start
```

The server listens on port `3000` by default. Use an HTTPS tunneling service or
another public reverse proxy to expose it, then set the application's
**Interactions Endpoint URL** to:

```text
https://<your-public-host>/interactions
```

The optional `PORT` environment variable can change the listening port.

### 4. Register the slash commands

In a separate terminal, run:

```bash
npm run register
```

Global commands may take up to an hour to appear in Discord after their first
registration.

For development with automatic restarts:

```bash
npm run dev
```

### 5. Install the bot

Install the application in a Discord server with the `bot` and
`applications.commands` scopes. Then use `/` in the server to see the registered
commands.

## Screenshots

The following demo shows the bot's Discord interaction flow and command
response:

![DiscordBot Team 7 getting started demo](assets/getting-started-demo.gif)

## Testing

Run the complete test suite:

```bash
npm test
```

Run coverage or focused fuzz tests:

```bash
npm run test:coverage
npm run test:fuzz
npm run test:fuzz:marta
```

## Contributors

| Contributor | Contribution |
| --- | --- |
| [Nabeel Gani](https://github.com/NabeelGani) | Project coordination and core bot functionality |
| Lekhana | Welcome and user-facing command features |
| Marta | Interactive command features and testing |
| Elsa | Frog-themed command and related tests |
| Derick | Joke command and related tests |
| Team 7 | Games, reminders, flashcards, note formatting, architecture, and test coverage |

## License

This project is licensed under the [MIT License](LICENSE).
