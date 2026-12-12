# Edit a resume

You can fine-tune the tailored resume of an application through Claude Code on your Mac. Claude
Code reads the resume text from the app, changes the words or the order, and makes the resume
again with the same checks as the resume skill. The application page then shows the new resume
as it prints.

**As** the person who runs this job search,
**I want** Claude Code to change the text of a tailored resume and make the resume again,
**so that** I can fine-tune a resume for an application and see it in the app.

## Acceptance criteria

### 1. Claude Code reads the resume text

- **Given** the application has a tailored resume
- **When** I ask Claude Code on my Mac to change the resume of the application
- **Then** Claude Code starts from the resume text that made the resume on the application page

### 2. Claude Code makes the resume again

- **Given** Claude Code changed the resume text of an application
- **When** Claude Code saves the change
- **Then** Claude Code tells me that the new resume is ready
- **And** the resume tab and the download show the new resume after I load the page again

### 3. A resume that does not fit on one page

- **Given** the change makes the resume longer than one page
- **When** Claude Code saves the change
- **Then** Claude Code tells me `The resume is 2 pages. It must fit on 1 page.`, with the number
  of pages
- **And** the resume tab and the download still show the resume from before

### 4. A bullet that names no achievement of the vault

- **Given** a bullet of the resume names an achievement that is not in a role note or a project
  note, or a part of the resume has no bullets or more than 10 bullets
- **When** Claude Code saves the change
- **Then** Claude Code tells me each problem with the part of the resume where it is, such as
  `Experience 1, bullet 3: no achievement with this name`
- **And** the resume tab and the download still show the resume from before

### 5. Text that the app cannot read

- **Given** the resume text has a mistake in its form, or it does not have a part that each
  resume needs, such as the name
- **When** Claude Code saves the change
- **Then** Claude Code tells me what is wrong, with the number of the line when the mistake is on
  one line
- **And** the resume tab and the download still show the resume from before

### 6. A new run of the resume skill replaces the edit

- **Given** Claude Code saved an edit of a resume
- **When** the resume skill runs again for the same application
- **Then** the resume tab shows the resume that the skill made, without the edit

## Assumptions

- You change the words and the order of a resume more often than the choice of what it holds. For
  a new choice, you run the resume skill again.
- The texts are my proposals: `The resume is 2 pages. It must fit on 1 page.` and
  `no achievement with this name`.

## Decisions

- **Claude Code edits the resume, and the app has no editor.** Claude Code changes what the app
  holds, and the app shows it. You chose this over an editor on the resume tab on 9 December
  2026.
- **You edit only a resume that exists.** The resume skill makes the first resume of an
  application. You chose this on 9 December 2026.
- **A new run of the resume skill does not ask before it replaces your edit.** You chose this on
  9 December 2026.
- **The app keeps only the current resume.** You do not need to undo a save. You said this on
  9 December 2026.
