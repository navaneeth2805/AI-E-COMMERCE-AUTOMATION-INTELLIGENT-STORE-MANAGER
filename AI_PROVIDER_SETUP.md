# Store assistant

The default local mode identifies common sales, inventory, customer-value, product and pending-order questions. It calculates the answer from the active store. Sales questions support today, yesterday, weekly, monthly and last 7/30/90 days in UTC. Other sales questions use the selected window. Inventory and customer values use their stated 30-day and lifetime windows.

To opt into model-assisted lookup selection, configure AI_PROVIDER as openai, anthropic or gemini, set AI_API_KEY and a model ID accessible to that account in AI_MODEL, and restart. In a real store the assistant offers a checkbox to send the typed question to that provider. Generated labels must match one of the supported operations. Store rows, customer lists, payment actions and unrestricted SQL are outside the model interface. Server code constructs the factual answer. No external model is used in demo mode.

Provider adapters use Chat Completions, Anthropic Messages or Gemini generateContent. Errors remain visible with no simulated success response. Live model access and cost depend on the configured account.

https://platform.openai.com/docs/api-reference/chat/create
https://platform.claude.com/docs/en/api/messages
https://ai.google.dev/api/generate-content
