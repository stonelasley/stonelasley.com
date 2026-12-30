---
status: accepted
date: 2026-12-30
---

# Clients set up their own login from an invite link

Stone no longer generates an Access Code for a Client. He previews their plan on the site, creates an invite link on `/clients`, and sends it however he likes. The Client opens it, enters their email and chooses a code. The link works once, for 7 days. Email and code sign them in anywhere else.

The email is there because a chosen code can't identify anyone: people pick guessable codes, and two Clients could pick the same one. So the API now stores Client emails, which it deliberately didn't before. In return a Client who forgets their code can reset it without asking Stone.

Previewing needs a session that reads every Private Post, so `_clients.yaml` marks one Client `owner: true`. Signed in through his login, the owner reads any Post and manages access from `/clients`. An Access Code never carries that power, and the owner's login needs a longer code (12 characters, not 8) and lasts 30 days, not a year.

## Considered Options

- **A chosen code on its own.** Rejected: one guess would be tried against every Client at once.
- **A personal link plus a code, with no email stored.** Rejected: anyone who loses the link or forgets the code has to come back to Stone.
- **Stone's own login through an identity provider.** Rejected: a second auth system for one person.

## Consequences

- Codes are stored as salted PBKDF2. Five wrong codes in a row lock a login for 15 minutes, which someone who knows the email can cause on purpose. Devices already signed in aren't affected.
- Setting up again, by invite or reset, signs out every other device. Revoking ends everything at once.
- Invite and reset tokens ride in the URL fragment, like emailed Access Codes, and are spent only when the form is submitted, so a messaging app's link preview can't use one up.
- Access Codes issued earlier work until their Client finishes setup. `sl issue` stays until every Client has moved.
- Stone's first login on each environment starts from `sl invite`, since nobody is signed in yet to invite him.
- Merging a plan update still publishes it at once to a Client who has access. The place to preview an update is the preview site, before the merge.
