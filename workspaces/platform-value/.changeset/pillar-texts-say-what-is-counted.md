---
'@veecode-platform/backstage-plugin-platform-value': patch
---

The texts of the Value tab say what each number counts, in English and in Portuguese:

- **Queue avoided** is the completed template runs that count in the period. Its label reads "completed runs".
- **Loss avoided** is what the connected sources measure as loss avoided.
- **Adoption** is the use of the platform in the period, as the measures count it.
- When `platformValue.pillars` puts a measure other than the default one at the head of **Time saved** or **Queue avoided**, the card shows the description of that measure. A configured measure without a `description` shows none.
- **How it is calculated** says that a run without an estimate takes the template's current one.

The names of the four pillars, the numbers and the configuration stay the same. A report that quotes the old text of a card needs the new one.
