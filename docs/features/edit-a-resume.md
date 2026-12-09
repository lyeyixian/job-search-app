# Edit a resume

You can change the tailored resume of an application in the app. On the resume tab of the
application page, you open the resume text, change the words or the order, and make the resume
again. The app makes the new resume in a few seconds and shows it as it prints. Claude Code on
your Mac can do the same edit for you, with the same checks. Use this to fine-tune a resume
before you apply.

**As** the person who runs this job search,
**I want** to change the text of a tailored resume, myself or through Claude Code, and see the
new resume in the app,
**so that** I can fine-tune a resume for an application without leaving the app.

## Acceptance criteria

### 1. Open the resume text

- **Given** the application has a tailored resume
- **When** I select `Edit resume` on the resume tab
- **Then** I see the resume text, which I can change
- **And** I see the current resume as it prints next to the text

### 2. Make the resume again

- **Given** I changed the resume text
- **When** I select `Save and update`
- **Then** I see `Updating the resume` and I cannot change the text
- **And** in less than 30 seconds the resume tab shows the new resume as it prints
- **And** the download gives the new resume

### 3. Stop an edit

- **Given** I changed the resume text
- **When** I select `Cancel`
- **Then** the resume tab shows the resume from before, with no change

### 4. A resume that does not fit on one page

- **Given** my change makes the resume longer than one page
- **When** I select `Save and update`
- **Then** I see `The resume is 2 pages. It must fit on 1 page.` with the number of pages
- **And** the text stays open with my change
- **And** the resume tab and the download still show the resume from before

### 5. A line that names no achievement of the vault

- **Given** a line of the resume names an achievement that is not in a role note or a project
  note, or a part of the resume has no lines or more than 10 lines
- **When** I select `Save and update`
- **Then** I see each problem with the part of the resume where it is, such as
  `Experience 1, line 3: no achievement with this name`
- **And** the text stays open with my change
- **And** the resume tab and the download still show the resume from before

### 6. Text that the app cannot read

- **Given** the resume text has a mistake in its form, or it does not have a part that each
  resume needs, such as the name
- **When** I select `Save and update`
- **Then** I see what is wrong and the number of the line in the text
- **And** the text stays open with my change
- **And** the resume tab and the download still show the resume from before

### 7. Leave with a change that I did not save

- **Given** I changed the resume text and did not save it
- **When** I go to a different tab or a different page
- **Then** I see `Leave and lose your change?` with `Leave` and `Stay`
- **When** I select `Stay`
- **Then** the text stays open with my change

### 8. An application with no resume

- **Given** the application has no tailored resume
- **When** I go to the resume tab
- **Then** I do not see `Edit resume`

### 9. Edit a resume on my phone

- **Given** I open the resume text on my phone
- **When** I look at the page
- **Then** the text and the resume are two tabs, `Text` and `Resume`, and one tab shows at a time
- **And** after `Save and update`, the page shows the `Resume` tab

### 10. A new run of the resume skill replaces my edit

- **Given** I saved an edit of a resume in the app
- **When** the resume skill runs again for the same application
- **Then** the resume tab shows the resume that the skill made, without my edit

### 11. Claude Code reads the resume text

- **Given** the application has a tailored resume
- **When** I ask Claude Code on my Mac to change the resume of the application
- **Then** Claude Code starts from the same resume text that I see with `Edit resume`

### 12. Claude Code makes the resume again

- **Given** Claude Code changed the resume text of an application
- **When** Claude Code saves the change
- **Then** Claude Code tells me that the new resume is ready
- **And** the resume tab and the download show the new resume after I load the page again

### 13. Claude Code gets the same problems as I do

- **Given** the change of Claude Code breaks a check of criterion 4, 5 or 6
- **When** Claude Code saves the change
- **Then** Claude Code tells me each problem with the same words that the app shows
- **And** the resume tab and the download still show the resume from before

## Assumptions

- You change the words and the order of a resume more often than the choice of what it holds. For
  a new choice, you run the resume skill again.
- The labels and texts are my proposals: `Edit resume`, `Save and update`, `Cancel`,
  `Updating the resume`, `The resume is 2 pages. It must fit on 1 page.`,
  `no achievement with this name`, `Leave and lose your change?`, `Leave`, `Stay`, `Text` and
  `Resume`.

## Decisions

- **Claude Code can edit a resume in the app.** You asked for this on 9 December 2026, so that
  an agent can fine-tune a resume with the same checks as the editor.
- **You edit the resume text in the app.** You asked for this on 9 December 2026. It replaces the
  decision of 14 November 2026 that you edit the text outside the app.
- **You edit only a resume that exists.** The resume skill makes the first resume of an
  application. You chose this on 9 December 2026.
- **The text and the resume are two tabs on a phone.** You chose this on 9 December 2026.
- **A new run of the resume skill does not ask before it replaces your edit.** You chose this on
  9 December 2026.
- **The app keeps only the current resume.** You do not need to undo a save. You said this on
  9 December 2026.
