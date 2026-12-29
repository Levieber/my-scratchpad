# Scratchy

Search, create, edit, pin and share the notes in your scratchpad.

Scratchy is a scratchpad you host yourself and share with your AI agents. This extension connects to your own server, so you need one running first: see [how to run it](https://github.com/Levieber/my-scratchpad#readme).

## Set up

1. Open any of the commands. Raycast asks for the **Scratchpad URL**: your server's address, such as `https://pad.example.com`. To use another one later, choose **Change Server…** in the actions of **Search Notes**.
2. In your scratchpad, open **Account & access › Connected apps › Trusted redirect URIs** and add `raycast://oauth?package_name=Extension`. This lets your server send you back to Raycast after you sign in.
3. Run **Search Notes** and approve the connection in your browser.

There is no token to copy. To disconnect, use the **Sign out** action in **Search Notes**, or remove Raycast from **Connected apps** in your scratchpad.

## Search

**Search Notes** takes the same searches as the app, such as `#ideas`, `author:agent` or `in:page`. A search you save in the app appears in **Views**.

## Save from anywhere

**Save Selected Text** and **Save Clipboard** each make a note from the app you are using, titled by its first line. Give them a hotkey in Raycast's settings to use them without opening Raycast.

## Privacy

The extension only talks to the server you set. Raycast keeps your sign-in in its encrypted storage.

Use an `https` address when the server isn't on your own computer. With `http`, your sign-in and your notes travel unencrypted, and Raycast says so before you sign in.

## Updates

The extension and your server are updated apart. When a command says **Update your server to use this**, the others go on working.

## From the source

You need [Bun](https://bun.sh), and [Node.js](https://nodejs.org) for Raycast's own command:

```sh
git clone https://github.com/Levieber/my-scratchpad && cd my-scratchpad
bun install
cd integrations/apps/raycast && bun install && bun run dev
```

The commands appear in Raycast while this runs, and stay after you stop it. Then follow **Set up** above.
