# Scratchy

Search, create, edit, pin and share the notes in your scratchpad.

Scratchy is a scratchpad you host yourself and share with your AI agents. This extension connects to your own server, so you need one running first: see [how to run it](https://github.com/Levieber/my-scratchpad#readme).

## Set up

1. Open any of the commands. Raycast asks for the **Scratchpad URL**: your server's address, such as `https://pad.example.com`. To use another one later, choose **Change Server…** in the actions of **Search Notes**.
2. In your scratchpad, open **Account & access › Connected apps › Trusted redirect URIs** and add `raycast://oauth?package_name=Extension`. This lets your server send you back to Raycast after you sign in.
3. Run **Search Notes** and approve the connection in your browser.

There is no token to copy. To disconnect, use the **Sign out** action in **Search Notes**, or remove Raycast from **Connected apps** in your scratchpad.

## Search

**Search Notes** takes the same searches as the app, such as `#ideas`, `author:agent` or `in:page`. A search you save in the app appears in **Saved Searches**.

## Save from anywhere

**Save Selected Text** and **Save Clipboard** each make a note from the app you are using, titled by its first line. Give them a hotkey in Raycast's settings to use them without opening Raycast.

## Privacy

The extension only talks to the server you set. Raycast keeps your sign-in in its encrypted storage.
