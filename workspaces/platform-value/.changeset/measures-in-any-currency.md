---
'@veecode-platform/backstage-plugin-platform-value': minor
'@veecode-platform/backstage-plugin-platform-value-backend': minor
'@veecode-platform/backstage-plugin-platform-value-common': minor
---

A query measure can be an amount in any currency. In its entry of `platformValue.measures`, set `unit: currency` and `currency` with the ISO 4217 code, such as `EUR` or `BRL`. The page writes the amount with the symbol and the decimals of that currency. The query must return amounts in that currency, because the plugin does not convert.

To change the currency of a measure that already has readings, give it a new `id`, and use that id in `pillars` if the old one is named there. The stored days keep the amounts they were collected with, and the plugin does not convert them.

`unit: usd` stays as it is, shown as `US$`, so a portal that does not use the new unit has nothing to change.

Upgrade both plugins, the frontend to 0.2.0 or later, before you set `unit: currency`. The Value tab of an earlier frontend does not open while a measure uses it.
