---
'devportal-marketplace-backend': minor
'devportal-marketplace-frontend': minor
'devportal-marketplace-frontend-dynamic': minor
---

Installing, enabling or configuring a plugin now warns when its configuration reads an environment variable that the portal process does not have. The change is stored as before. The screen and the backend log name the variables, and the answer of the four write routes has them in `warnings.missingEnvironmentVariables`. `${NAME:-fallback}` with a fallback and the escaped `$${NAME}` give no warning. When the stored configuration cannot be read for this check, the change still counts as done, and the backend log says so.
