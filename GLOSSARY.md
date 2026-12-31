# stonelasley.com

Stone Lasley's personal website: a portfolio of his development work and a home for content about his interests, some of it shared privately with coaching clients.

## Content

**Content Area**:
A top-level subject the site publishes in: Recipes, Watches, AI & Development, or Training.
_Avoid_: Category, section, blog (when meaning one area)

**Post**:
A single published piece of content in one Content Area, with a title, slug, date, tags, and body.
_Avoid_: Article, entry, page

**Draft**:
A Post that is written but not yet published, so readers cannot see it.
_Avoid_: Unpublished post, WIP

**Recipe**:
A Post in the Recipes area that also carries structured cooking details such as times, servings, and ingredients.

**Food**:
Something a Recipe's ingredients name, declared in the content repo's foods file with its calories, protein, carbs and fat per 100 g, the source of those numbers, and the weight of one when it's counted by `each`. A Recipe's macros per serving are computed from its foods when it is read.
_Avoid_: Ingredient (when meaning the declared food, not one line of a Recipe)

**Amount**:
A number in a Recipe's ingredient notes or body that scales with the batch, written in braces with its unit, such as `{60 g}` or `{6}`. The page rewrites it when a reader changes the batch or units.

**Watch**:
A Post in the Watches area: a Make Post, a Reference Post or a Concept. Whether Stone owns an example is irrelevant to the Post.
_Avoid_: Watch catalog entry (no catalog exists yet)

**Reference Post**:
A Watch about one Reference, carrying structured specs for it.

**Concept**:
A Watch about one Stone imagined for a real Make, with an invented reference. Its title always says Concept, and it may name the real Reference it is based on.
_Avoid_: Fantasy build, fantasy watch, mock-up

**Make Post**:
A Watch about a Make as a whole. It names a make and no Reference, and carries no specs. Each make has at most one.
_Avoid_: Manufacturer page, brand page

**Reference**:
A manufacturer's model number identifying one watch design, such as Rolex 16610. Close variants of it may be covered by the same Watch.
_Avoid_: Model (when meaning the number), SKU

**Make**:
The company a Watch's Reference is from, such as Patek Philippe, written the way the content repo's makes file names it. A Post may use one of the make's aliases instead; it is stored under the name.
_Avoid_: Brand, manufacturer

## Workouts

**Routine**:
One planned training day from Stone's Hevy account: its exercises in order, with sets, reps and rest.
_Avoid_: Workout (a session actually done), program

**Split**:
The Routines Stone is training now: those in the one Hevy folder the site shows.

## Access

**Client**:
A coaching client of Stone's who has been granted access to private Training content.
_Avoid_: User, member, customer

**Audience**:
Who may read a Post: Public (anyone), Clients (every Client), or one or more named Clients.
_Avoid_: Visibility, permission, role

**Private Post**:
A Post whose Audience is anything other than Public. Never appears in search.
_Avoid_: Protected content, members-only

**Owner**:
Stone, as the one Client who may read every Private Post and manage the others' access.
_Avoid_: Admin (that's the API's admin token), superuser

**Invite**:
A one-use link Stone sends a Client, from which they set up their Login. It expires after 7 days.
_Avoid_: Magic link, activation

**Login**:
The email and password a Client chose for themselves, which open the Posts whose Audience includes that Client. A Client has at most one.
_Avoid_: Account, access code
