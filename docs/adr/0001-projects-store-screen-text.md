# Projects store screen text and carry a format number

Projects must keep opening in every later version of EZADT, with no cut-off. They store setting names and choices as they appear on screen. We kept that and added a format number with a list of renames, because replacing the text with internal names would touch most of the wizard and change every saved file.

## Consequences

- Adding, removing or rewording a saved setting raises `projectFormat` in `packaging/project.js`. Renames and removals go in the lists beside it. Each entry points to the current wording, including entries from earlier formats.
- The default for a new setting must build the same package as before the setting existed. Earlier projects receive it without a message.
- An older copy of EZADT refuses a newer project. Opening it could drop settings without telling the user.
- `tests/fixtures/projects/` keeps projects saved in each format. Never edit or replace them. Run the tests with `SAVE_PROJECTS=1` once to save a new format.
