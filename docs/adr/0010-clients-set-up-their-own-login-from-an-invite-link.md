---
status: accepted
date: 2026-12-30
---

# Clients set up their own login from an invite link

Until now Stone generated an Access Code for each Client. Now he previews their plan on the site, creates an invite link on `/clients`, and sends it however he likes. The Client opens it, enters their email and chooses a password. The link works once, for 7 days. Email and password sign them in anywhere else.

The email is there because a password alone can't identify anyone: people pick guessable passwords, and two Clients could pick the same one. So the API now stores Client emails, which it deliberately didn't before. In return a Client who forgets their password can reset it without asking Stone.

Previewing needs a session that reads every Private Post, so `_clients.yaml` marks one Client `owner: true`. Signed in through his login, the owner reads any Post and manages access from `/clients`. The owner's login needs a longer password (12 characters, not 8) and lasts 30 days, not a year.

## Considered Options

- **A password on its own, with no email.** Rejected: one guess would be tried against every Client at once.
- **A personal link plus a password, with no email stored.** Rejected: anyone who loses the link or forgets the password has to come back to Stone.
- **Stone's own login through an identity provider.** Rejected: a second auth system for one person.

## Consequences

- Passwords are stored as salted PBKDF2. Five wrong passwords in a row lock a login for 15 minutes, which someone who knows the email can cause on purpose. Devices already signed in aren't affected.
- Setting up again, by invite or reset, signs out every other device. Revoking ends everything at once.
- Invite and reset tokens ride in the URL fragment, which browsers never send, and are spent only when the form is submitted, so a messaging app's link preview can't use one up.
- Access Codes are gone, along with `sl issue` and the email that carried one. None had been sent, so there was nothing to migrate.
- Stone's first login on each environment starts from `sl invite`, since nobody is signed in yet to invite him.
- Merging a plan update still publishes it at once to a Client who has access. The place to preview an update is the preview site, before the merge.
