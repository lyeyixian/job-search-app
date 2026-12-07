# Application board

The board is the first thing you see when you open the app. It shows each application as a card,
grouped by status. You use it to see where the search stands and which application to work on
next, and you change the status of an application from its card.

**As** the person who runs this job search,
**I want** to see all my applications grouped by status,
**so that** I know which one to act on next.

## Acceptance criteria

### 1. See the applications by status

- **Given** I have applications with different statuses
- **When** I open the app
- **Then** I see one column for each of `analyzed`, `applied`, `interviewing` and `offer`
- **And** each application is a card in the column of its status
- **And** each column shows the number of its cards

### 2. Finished applications stay out of the way

- **Given** some applications are `accepted`, `rejected` or `dropped`
- **When** I open the board
- **Then** those applications are in a closed group at the end of the board
- **And** the group shows the number of applications for each of the three statuses
- **When** I open the group
- **Then** I see a card for each of those applications

### 3. Read a card

- **Given** an application is on the board
- **When** I look at its card
- **Then** I see the company, the title, the region, the verdict and the direction check
- **And** I see if the application has a tailored resume

### 4. The best fits come first

- **Given** a column has more than one card
- **When** I look at the column
- **Then** the cards are in the order `strong-fit`, `good-fit`, `stretch`, `skip`
- **And** a card with no verdict comes after `skip`
- **And** cards with the same verdict show the application with the latest `captured` day first

### 5. Narrow the board

- **Given** I am on the board
- **When** I choose a company, a region, a verdict or a direction check
- **Then** the board shows only the cards that match all my choices
- **And** I can choose one value for each of the four
- **And** each column shows the number of cards that match
- **When** I clear my choices
- **Then** all the cards come back

### 6. Open an application

- **Given** I am on the board
- **When** I select a card
- **Then** I see the page of that application

### 7. A status with no applications

- **Given** no application has the status `offer`
- **When** I open the board
- **Then** the `offer` column is still there, and it shows zero

### 8. Use the board on a phone

- **Given** I open the board on my phone
- **When** I look at a column
- **Then** I can read each card without zooming
- **And** I can swipe sideways to go to the next column

### 9. An application with a wrong status still shows

- **Given** an application has a status that the vault's rules do not permit
- **When** I open the board
- **Then** its card is in the `analyzed` column
- **And** the card has a warning that names the status

### 10. Drag a card to change its status

- **Given** an application is on the board
- **When** I drag its card to a different column
- **Then** the card is in that column, and the application has the status of the column
- **And** the counts of the two columns change
- **When** I select **Refresh** or open the board again
- **Then** the card is still in the column of the new status

### 11. Change the status from the menu of a card

- **Given** an application is on the board, on a phone or on a computer
- **When** I open the status menu on its card and choose a different status
- **Then** the card moves to the column of that status
- **And** I can choose `accepted`, `rejected` and `dropped`, which have no column

### 12. A change that the app cannot save

- **Given** the app cannot save a change
- **When** I choose a different status for a card
- **Then** the card stays in the column of its old status
- **And** I see a message that the status did not change

### 13. See a card move

- **Given** I am on the board
- **When** I drag a card over a column
- **Then** the card that I drag fades, and the column under it has a highlight
- **When** a card changes its column
- **Then** the card slides from its old place to the new one, and the other cards slide to close
  the gap
- **When** my device is set to reduce motion
- **Then** the card goes to its new column with no slide

## Assumptions

- All the applications, about 40, have the status `analyzed` today. The first column is long until you start
  to apply.
- You change a status in the app or through Claude Code on your Mac. After the app has an
  application, a change to the status in `posting.md` does nothing.
- On a phone you use the status menu. A drag across columns that you swipe to is hard to do.

## Decisions

- **A board, not a table.** You chose the board on 13 Nov 2026. I proposed a table because one
  column holds all the cards today.
- **Finished applications start closed.** An application that is `accepted`, `rejected` or
  `dropped` needs no more action from you.
- **The status changes from the board.** This is the first change that the app makes. You chose
  this order on 5 Dec 2026.
- **Drag and drop, with a menu too.** You chose drag and drop on 6 Dec 2026. The menu is for
  the phone and for the finished statuses.
- **Cards move with motion.** You asked for animations on 8 Dec 2026, because the moves felt
  static.
- **The app owns the status.** A new application takes its status from `posting.md` one time.
  After that, only the app and Claude Code change it. You chose this on 6 Dec 2026.
