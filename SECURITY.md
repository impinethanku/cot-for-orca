# Security

Found something that could expose someone's chats or files? Please don't open an issue. Use **Security → Report a vulnerability** on this repository, so it stays private until it's fixed.

CoT runs as a trusted worker. It opens Orca's chat database read-only, opens the files you click and makes one network request: once a day it asks GitHub whether a newer version is out.
