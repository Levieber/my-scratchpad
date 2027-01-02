# Changelog

## [0.17.0](https://github.com/Levieber/my-scratchpad/compare/v0.16.0...v0.17.0) (2027-01-02)


### Features

* following a link opens the note the server names, in every client ([#704](https://github.com/Levieber/my-scratchpad/issues/704)) ([da8ee70](https://github.com/Levieber/my-scratchpad/commit/da8ee70e6f880763416b62a3f1a1b99ca51d0276))


### Bug Fixes

* **pwa:** keep the note footer on one line while saving on narrow screens ([#707](https://github.com/Levieber/my-scratchpad/issues/707)) ([2864385](https://github.com/Levieber/my-scratchpad/commit/2864385e308940a3a3dde4b6dd30b3c23dcd39b5))
* **web:** a list that gets no answer says so after 15 seconds, not 48, and a slow one loads while you save ([#694](https://github.com/Levieber/my-scratchpad/issues/694)) ([a294801](https://github.com/Levieber/my-scratchpad/commit/a294801b58e1fc9716ff9f2cda779633db6a0c8e))
* **web:** an answer that comes late no longer takes you from the note you opened since ([#709](https://github.com/Levieber/my-scratchpad/issues/709)) ([5565915](https://github.com/Levieber/my-scratchpad/commit/55659152f40e79235836f364901166536e73fd65))
* **web:** deleting a note that changed elsewhere since you saw it leaves it there, and says so ([#699](https://github.com/Levieber/my-scratchpad/issues/699)) ([9012994](https://github.com/Levieber/my-scratchpad/commit/901299428fb54d08480f991427b838b6354421c4))
* **web:** saving a note while a list loads no longer says that the load failed ([#689](https://github.com/Levieber/my-scratchpad/issues/689)) ([2085691](https://github.com/Levieber/my-scratchpad/commit/2085691a128e84105b1fa0bb34dba62c78728f5c))
* **web:** the Share dialog says when it can't make a link, and asks nothing of one that is ending ([#696](https://github.com/Levieber/my-scratchpad/issues/696)) ([4f467de](https://github.com/Levieber/my-scratchpad/commit/4f467def03a341dcde37910de463070121a28d7d))
* **web:** typing after an unanswered save doesn't conflict with your own text, and harden offline tests and guidance ([#701](https://github.com/Levieber/my-scratchpad/issues/701)) ([cb8ef75](https://github.com/Levieber/my-scratchpad/commit/cb8ef75c4ae69ae7a49c53b462c14b71bfa9d1d5))
* **web:** what you type while a new note is saved isn't refused when its page was deleted ([#697](https://github.com/Levieber/my-scratchpad/issues/697)) ([f1789f2](https://github.com/Levieber/my-scratchpad/commit/f1789f2ca2d2fa2e52b9393340591df083990c30))

## [0.16.0](https://github.com/Levieber/my-scratchpad/compare/v0.15.0...v0.16.0) (2026-12-31)


### ⚠ BREAKING CHANGES

* **forms:** an amount sent to a form without a sign is now positive. Type a minus (or tap `±`) for an expense (`-42.50`), and check the entries forms already made: an income may have been saved as negative.
* **cli:** `pad` exits 1 for flags that it used to ignore: `ls --count` with `--limit`, `--sort`, `--formula` or `--input`; `activity --count` with `--limit` or `--offset`; `share --renew` with `--tz`; `share --preview` with `--embeds` or `--links`; and `files --unused` with `--note`. Take the ignored flag out of the script: except for `files`, the answer is the one it gave before.
* **cli:** `pad status` exits 1 when the server doesn't answer, or wasn't asked. A script that runs it only to read its output has to allow that.
* **cli:** `pad` prints on stdout only what the next command reads. A script that reads a new token's id, `(no notes)`, the notes shared along with another, the space files use or "unchanged" from stdout finds them on stderr, or in `--json`. Output that can't be written now exits 1.

### Features

* **cli:** any request to the API can be sent with the sign-in pad has ([#656](https://github.com/Levieber/my-scratchpad/issues/656)) ([3713115](https://github.com/Levieber/my-scratchpad/commit/371311555eb9f36e571efc101c09aa291556d9c1))
* **cli:** one command acts on several notes, and a refusal says what to do next ([d75d2fe](https://github.com/Levieber/my-scratchpad/commit/d75d2fe44354a7a172fd4afeeb45cfce20efc70a))
* **cli:** output goes into the next command as it is, and a failed write is never silent ([d35f3cd](https://github.com/Levieber/my-scratchpad/commit/d35f3cdc05ea0bc5582c8e94896c7b4f6eeaee8d))
* **docs:** a page says what to do when a key or a link leaks ([#683](https://github.com/Levieber/my-scratchpad/issues/683)) ([aa42791](https://github.com/Levieber/my-scratchpad/commit/aa42791cb246bd8272007923ba0d3006dc0475c0))
* **raycast:** commands go on working with a server of another version, and a missing permission can be added ([#658](https://github.com/Levieber/my-scratchpad/issues/658)) ([85a1888](https://github.com/Levieber/my-scratchpad/commit/85a1888e345da4f93cc3f829b4734f716aa845c4))
* sharing says when a visitor would see no text, and what is shared with a note can be ended later ([#646](https://github.com/Levieber/my-scratchpad/issues/646)) ([8549865](https://github.com/Levieber/my-scratchpad/commit/85498658bdb9374686f4dcf25906a91979c3258d))
* **web:** backups are listed by day, and a day is found in a calendar ([#665](https://github.com/Levieber/my-scratchpad/issues/665)) ([4b98492](https://github.com/Levieber/my-scratchpad/commit/4b98492c4338c4c0430ca7dad1f2e8e437efb30f))
* **web:** on a phone, account pages start at the top, and access tokens list before the form ([#664](https://github.com/Levieber/my-scratchpad/issues/664)) ([79b1a01](https://github.com/Levieber/my-scratchpad/commit/79b1a01d051ac094390fc61eb8d7c4ec803daaf1))
* **web:** signed-in devices say since when, and a long title shows that there is more ([#663](https://github.com/Levieber/my-scratchpad/issues/663)) ([984ba62](https://github.com/Levieber/my-scratchpad/commit/984ba62705636d00f6c74249a9bd28562dac9d27))


### Bug Fixes

* a code fence in a note's front matter no longer hides the tasks below it ([#662](https://github.com/Levieber/my-scratchpad/issues/662)) ([10dc567](https://github.com/Levieber/my-scratchpad/commit/10dc567dc5d479dd489e44d24fb705905756b093))
* **api:** the playground counts each component it works out ([#647](https://github.com/Levieber/my-scratchpad/issues/647)) ([14b2934](https://github.com/Levieber/my-scratchpad/commit/14b2934cbb4bce3dbb2696d58603ab9b39fe3c1a))
* **cli:** a flag that would be ignored beside another is refused, and a command's help says which can't go together ([0515101](https://github.com/Levieber/my-scratchpad/commit/0515101b33f5826e206487f9828cf3d678ecd2ba))
* **forms:** a money answer keeps the sign it was typed with ([3350be3](https://github.com/Levieber/my-scratchpad/commit/3350be3ca641409ea0854c6d544540072b219376))
* **mcp:** a tool says which of its arguments can't go together ([#668](https://github.com/Levieber/my-scratchpad/issues/668)) ([13dbe92](https://github.com/Levieber/my-scratchpad/commit/13dbe924e52a4bbff4896a8b71f3bbda6eaf8ecb))
* **mcp:** a wrong name is told with the tool that lists the right ones, and a rename's answer has a limit ([#653](https://github.com/Levieber/my-scratchpad/issues/653)) ([ca24f04](https://github.com/Levieber/my-scratchpad/commit/ca24f04cb51a135ccb4b282f47e802477fc175d2))
* **raycast:** a save that gets no answer says that it may have been saved, and keeps your text ([#657](https://github.com/Levieber/my-scratchpad/issues/657)) ([f0ad6fe](https://github.com/Levieber/my-scratchpad/commit/f0ad6fea61a219ec071a6d869b67f5f21ec9a9d8))
* **web:** a list nested with tabs is shown nested ([#643](https://github.com/Levieber/my-scratchpad/issues/643)) ([065004f](https://github.com/Levieber/my-scratchpad/commit/065004f0d16041650a252b1179ee124f10b2d576))
* **web:** code that opens beside a list marker keeps all its lines ([#645](https://github.com/Levieber/my-scratchpad/issues/645)) ([f4ec1a0](https://github.com/Levieber/my-scratchpad/commit/f4ec1a073be5ebd0d8be9bc0394f70cc6052db19))
* **web:** Escape never takes away an app's tag limit, and cleared fields keep their suggestions closed ([#666](https://github.com/Levieber/my-scratchpad/issues/666)) ([42bb1e7](https://github.com/Levieber/my-scratchpad/commit/42bb1e7c5d123759939ff34ec02b1865606225e8))
* **web:** the tab's icon shows without waiting for the app, and Cloudflare adds no script to the page ([#649](https://github.com/Levieber/my-scratchpad/issues/649)) ([0cd995a](https://github.com/Levieber/my-scratchpad/commit/0cd995a97b7c1d7d02caadaa4574f59a29276455))


### Performance

* **mcp:** the types of the answers cost an agent a fifth less ([#652](https://github.com/Levieber/my-scratchpad/issues/652)) ([c79ebb7](https://github.com/Levieber/my-scratchpad/commit/c79ebb79076cc25d54c07abec35039048d0622d2))

## [0.15.0](https://github.com/Levieber/my-scratchpad/compare/v0.14.2...v0.15.0) (2026-12-29)


### ⚠ BREAKING CHANGES

* **mcp:** `scratchpad_get` answers a note over 16,000 characters with `sections` and `left_out`, without its `body`. An instruction or a script that reads the whole text of a long note has to pass `full: true`.
* **mcp:** the MCP tools that save or restore a note answer its id, title, `updated_at` and `problems`, and no longer the whole note. A script or an instruction that reads the text, the tags or the author from that answer has to call `scratchpad_get` with the id.

### After updating

* if `PAD_URL` is always set in your terminal to a server other than your coding agent's, `pad` now refuses to run there, where it used to ignore the address and use the agent's server; unset `PAD_URL`, or run `env -u PAD_AGENT pad` to use your own sign-in ([2abb30d](https://github.com/Levieber/my-scratchpad/commit/2abb30ddc77e7c82075b78673091e3326852ef2a))
* if two servers share a bucket, update the real one first, since the first to start takes it and the other stops; give the other a bucket of its own, or none ([9fd3417](https://github.com/Levieber/my-scratchpad/commit/9fd3417e58a16fc83d5b50c74ccf612c54b2fd68))


### Features

* **access:** limit an access token or an app to one tag ([#576](https://github.com/Levieber/my-scratchpad/issues/576)) ([9e79ad3](https://github.com/Levieber/my-scratchpad/commit/9e79ad39b131c23a34c12f0a304a11982a4464c0))
* **data:** import a backup as it was downloaded ([#592](https://github.com/Levieber/my-scratchpad/issues/592)) ([ddd83b9](https://github.com/Levieber/my-scratchpad/commit/ddd83b9b9ef266239feea5107fb78f492f23eb10))
* **docs:** every setting is on one page of the documentation, in both languages ([#635](https://github.com/Levieber/my-scratchpad/issues/635)) ([c5befa6](https://github.com/Levieber/my-scratchpad/commit/c5befa6b9063cc8195e31d2e3a5dc8c664940d8c))
* **docs:** guides for pad, agents and access tokens ([#595](https://github.com/Levieber/my-scratchpad/issues/595)) ([eafa30b](https://github.com/Levieber/my-scratchpad/commit/eafa30be265c91fdcabc99b404c4d9d6fa99ba74))
* **docs:** how to run your own server, in the app ([#593](https://github.com/Levieber/my-scratchpad/issues/593)) ([19b173c](https://github.com/Levieber/my-scratchpad/commit/19b173c5a87bd72ca8a38407552a139b8d5e2343))
* **files:** a server changes only its own bucket ([9fd3417](https://github.com/Levieber/my-scratchpad/commit/9fd3417e58a16fc83d5b50c74ccf612c54b2fd68))
* **mcp:** a change to a note answers what the next call needs, and every tool says its hints ([d7eadee](https://github.com/Levieber/my-scratchpad/commit/d7eadee7b3d2fbaf633a4a714eb2946087268299))
* **mcp:** a long note is read in parts, by its sections or its lines ([1be3c59](https://github.com/Levieber/my-scratchpad/commit/1be3c59907abd6843ff2e0a37c2783e46886483a))
* **pwa:** limit an app or an access token to one tag ([#579](https://github.com/Levieber/my-scratchpad/issues/579)) ([4698930](https://github.com/Levieber/my-scratchpad/commit/46989300fc225e7674a7f029bd47caf2ddad6377))


### Bug Fixes

* **access:** read a limit's tag the same with or without its # ([#585](https://github.com/Levieber/my-scratchpad/issues/585)) ([496038a](https://github.com/Levieber/my-scratchpad/commit/496038a9aeff8b8647df8bb4eb5c63dc4ebb4ff5))
* **access:** refuse an approval with a field it doesn't know ([#582](https://github.com/Levieber/my-scratchpad/issues/582)) ([b3e6e92](https://github.com/Levieber/my-scratchpad/commit/b3e6e928bdad7ca81d960d909176990e76a898bd))
* **cli:** pick a free port and report startup failures in release smoke test ([#578](https://github.com/Levieber/my-scratchpad/issues/578)) ([cf56e7a](https://github.com/Levieber/my-scratchpad/commit/cf56e7a284e508b006b250dea53c2757e0ca16c9))
* **docs:** say how to restore a backup without naming a file of the repository ([#597](https://github.com/Levieber/my-scratchpad/issues/597)) ([11e0263](https://github.com/Levieber/my-scratchpad/commit/11e026329e21c9454e20f2d125a9aedb535c91d1))
* **pad:** keep pad files rm and get to files, whatever the id holds ([#618](https://github.com/Levieber/my-scratchpad/issues/618)) ([4924952](https://github.com/Levieber/my-scratchpad/commit/49249525fab9aa51fc117b81428ea4fdbf50cb00))
* **pad:** refuse an address that isn't the agent's server ([#594](https://github.com/Levieber/my-scratchpad/issues/594)) ([2abb30d](https://github.com/Levieber/my-scratchpad/commit/2abb30ddc77e7c82075b78673091e3326852ef2a))
* **pwa:** keep account hub and access tokens form inside their card from 320px up ([#583](https://github.com/Levieber/my-scratchpad/issues/583)) ([a855476](https://github.com/Levieber/my-scratchpad/commit/a855476c4f10c20280e7668e264ff367678de235))
* **pwa:** open a note whose left edit is being sent, and show one that comes late ([#584](https://github.com/Levieber/my-scratchpad/issues/584)) ([716e298](https://github.com/Levieber/my-scratchpad/commit/716e298a2a6fc052ef386fa02bb4f3c91c392c49))
* tasks below indented backticks, or in a note with Windows line endings, are counted ([#639](https://github.com/Levieber/my-scratchpad/issues/639)) ([7c16fc5](https://github.com/Levieber/my-scratchpad/commit/7c16fc5b19a174280ce45cd4266b3febad9d12ac))
* **web:** a shared page treats footnotes as it does the rest of the note ([#642](https://github.com/Levieber/my-scratchpad/issues/642)) ([d45a89e](https://github.com/Levieber/my-scratchpad/commit/d45a89e31a349f7a5c6217a3360ed1673cf3481e))


### Performance

* **web:** keep typing in search from redrawing the notes list ([#611](https://github.com/Levieber/my-scratchpad/issues/611)) ([1c5064e](https://github.com/Levieber/my-scratchpad/commit/1c5064ee22774dff7b4153438809f7f6b4e25451))

## [0.14.2](https://github.com/Levieber/my-scratchpad/compare/v0.14.1...v0.14.2) (2026-12-25)


### Bug Fixes

* keep every note when two get the same id ([#571](https://github.com/Levieber/my-scratchpad/issues/571)) ([ee0e50e](https://github.com/Levieber/my-scratchpad/commit/ee0e50e06deea55122cee05b79e70ed7b29705c1))

## [0.14.1](https://github.com/Levieber/my-scratchpad/compare/v0.14.0...v0.14.1) (2026-12-25)


### Bug Fixes

* **mcp:** stop telling agents their model is ignored ([#566](https://github.com/Levieber/my-scratchpad/issues/566)) ([a4016df](https://github.com/Levieber/my-scratchpad/commit/a4016dfbf5619d5d8499f93dffff45706ca3204f))
* **pwa:** take HEIC photos in Safari and say what to do elsewhere ([#568](https://github.com/Levieber/my-scratchpad/issues/568)) ([bc57499](https://github.com/Levieber/my-scratchpad/commit/bc574997f5f8d41dfdf710c926ffe607489667bc))

## [0.14.0](https://github.com/Levieber/my-scratchpad/compare/v0.13.0...v0.14.0) (2026-12-25)


### After updating

* to use files, run `pad login` once, `pad agent add` again for each agent, and connect remote apps again; everything else keeps working without it ([2248aaa](https://github.com/Levieber/my-scratchpad/commit/2248aaa35a580a682a813625d6d39425a8c80128))


### Features

* **files:** delete the files nothing uses ([#538](https://github.com/Levieber/my-scratchpad/issues/538)) ([9889512](https://github.com/Levieber/my-scratchpad/commit/9889512787b832b37d28c0baf69ea97252816562))
* **files:** export and import notes with their files ([#537](https://github.com/Levieber/my-scratchpad/issues/537)) ([2248aaa](https://github.com/Levieber/my-scratchpad/commit/2248aaa35a580a682a813625d6d39425a8c80128))
* **files:** keep files in a bucket of their own when one is set ([#539](https://github.com/Levieber/my-scratchpad/issues/539)) ([c29330b](https://github.com/Levieber/my-scratchpad/commit/c29330bcd8cfe07b4db2c88c669150e0c068f3d5))
* **files:** list files in exports and backups, and restore them ([#536](https://github.com/Levieber/my-scratchpad/issues/536)) ([fcd6b9b](https://github.com/Levieber/my-scratchpad/commit/fcd6b9b4748fee147a44738611f0e36b8fbf1a5b))
* **files:** send a file in parts and go on after a cut ([#540](https://github.com/Levieber/my-scratchpad/issues/540)) ([0ce0aa6](https://github.com/Levieber/my-scratchpad/commit/0ce0aa6352f734657d58aa79c28ef39ed4d6b798))
* **files:** store files for notes through the api ([#533](https://github.com/Levieber/my-scratchpad/issues/533)) ([aecb985](https://github.com/Levieber/my-scratchpad/commit/aecb985e1de46a684d30757aeccf55a037266b25))
* **files:** store images as webp, animations included ([#534](https://github.com/Levieber/my-scratchpad/issues/534)) ([c3576d8](https://github.com/Levieber/my-scratchpad/commit/c3576d817bc2d80ab9fc2b90b3638a1231c1bd99))
* **files:** try again after a cut and say how far it got ([#541](https://github.com/Levieber/my-scratchpad/issues/541)) ([a7f7326](https://github.com/Levieber/my-scratchpad/commit/a7f732627c904dc5d904eabbde615d79b619ad74))
* list and revoke password reset links ([#532](https://github.com/Levieber/my-scratchpad/issues/532)) ([86de74f](https://github.com/Levieber/my-scratchpad/commit/86de74fcdcedaab8e8f85c723ddf469f0aecf009))
* **pad,mcp:** attach files to notes and list them ([#542](https://github.com/Levieber/my-scratchpad/issues/542)) ([808b1b0](https://github.com/Levieber/my-scratchpad/commit/808b1b08e9c48987fa3f04fbe2c092a47bd7ce73))
* **pwa:** add images and files by paste, drop or pick ([#544](https://github.com/Levieber/my-scratchpad/issues/544)) ([1e6b0d8](https://github.com/Levieber/my-scratchpad/commit/1e6b0d8de4afa1903accadbb30250083d36e470a))
* **pwa:** make a note of photos and files shared from another app ([#547](https://github.com/Levieber/my-scratchpad/issues/547)) ([26485f7](https://github.com/Levieber/my-scratchpad/commit/26485f74e741a9da113888939e921dc4fa0340ae))
* **pwa:** show a note's images and files in the Read view ([#543](https://github.com/Levieber/my-scratchpad/issues/543)) ([8c887ed](https://github.com/Levieber/my-scratchpad/commit/8c887edc25dddd05fd0ef72313c34039620b80d8))
* **pwa:** show images already seen when offline ([#545](https://github.com/Levieber/my-scratchpad/issues/545)) ([6fcd490](https://github.com/Levieber/my-scratchpad/commit/6fcd490d44fc163f7d3fa06c258d310813dd634a))
* reset a forgotten password with a single-use link ([#528](https://github.com/Levieber/my-scratchpad/issues/528)) ([922470a](https://github.com/Levieber/my-scratchpad/commit/922470a122c95476b36c3fb4d10586508dc5cd88))
* restore a removed account within 30 days ([#527](https://github.com/Levieber/my-scratchpad/issues/527)) ([cfb2819](https://github.com/Levieber/my-scratchpad/commit/cfb28195a5e4ae3e9abde880711d9050baac1fdd))
* see every file, what uses it, and delete one for good ([#551](https://github.com/Levieber/my-scratchpad/issues/551)) ([4400485](https://github.com/Levieber/my-scratchpad/commit/4400485a6a114d18eefdcd7a715641e873102e09))
* show a shared note's images and files through its link ([#546](https://github.com/Levieber/my-scratchpad/issues/546)) ([000a28f](https://github.com/Levieber/my-scratchpad/commit/000a28fb7b5fec54e265cf49d51e8d63dd4b103c))


### Bug Fixes

* an update of the app reaches a browser whatever its size ([#552](https://github.com/Levieber/my-scratchpad/issues/552)) ([c3aba1c](https://github.com/Levieber/my-scratchpad/commit/c3aba1c7026b166711de7fae6c1053299d8e6ba8))
* **files:** a photo picked in Safari on a Mac is sent as a JPEG ([#553](https://github.com/Levieber/my-scratchpad/issues/553)) ([71c8b6e](https://github.com/Levieber/my-scratchpad/commit/71c8b6eeb2281f98debe8431176517bb9d40a322))
* **pwa:** offer an installed app for photos after an update ([#550](https://github.com/Levieber/my-scratchpad/issues/550)) ([e96ac50](https://github.com/Levieber/my-scratchpad/commit/e96ac507c4f36a83b1d7bce27d418b799839e373))
* **pwa:** offer the installed app for photos and files in the share menu ([#549](https://github.com/Levieber/my-scratchpad/issues/549)) ([ba2e865](https://github.com/Levieber/my-scratchpad/commit/ba2e865124694e7b862a00cef5a4cc9db3d4c5fb))

## [0.13.0](https://github.com/Levieber/my-scratchpad/compare/v0.12.0...v0.13.0) (2026-12-24)


### ⚠ BREAKING CHANGES

* **api:** Removed the deprecated `GET /api/shared/{token}`, `GET /api/invites/preview/{token}`, and `POST /api/invites/{token}/accept` routes plus the legacy `/invite/<token>` browser route so secrets are never passed in API URL paths or invite URLs. External callers must use `GET /api/shared/note`, `GET /api/invites/preview`, and `POST /api/invites/accept` with the secret in the `X-Pad-Link` header; invite links use `/invite#<token>`. Existing `/s/<token>` browser pages continue to work.

### Features

* **api:** remove path-secret share and invite endpoints ([662071f](https://github.com/Levieber/my-scratchpad/commit/662071fd15b904533d0878942c026ac62bf82a7c))
* choose a private or standard address for each share link ([#526](https://github.com/Levieber/my-scratchpad/issues/526)) ([cc1682e](https://github.com/Levieber/my-scratchpad/commit/cc1682e842d202ddd96d91610fd022f13a91dd49))
* **web:** make a shared note's page scroll, print and read like a page of its own ([#523](https://github.com/Levieber/my-scratchpad/issues/523)) ([0e1404e](https://github.com/Levieber/my-scratchpad/commit/0e1404efcb5f6226258e54aa9dc9413d5dc5d47b))
* **web:** outline, heading links and code copy on shared notes ([#524](https://github.com/Levieber/my-scratchpad/issues/524)) ([ed6fc77](https://github.com/Levieber/my-scratchpad/commit/ed6fc7793b9469c5a7173e44ae50bbfa2e1cd2f5))


### Bug Fixes

* **activity:** keep the real date of new activity after importing a future one ([#517](https://github.com/Levieber/my-scratchpad/issues/517)) ([2696f0e](https://github.com/Levieber/my-scratchpad/commit/2696f0ee36095f9e57303fab5ca47443b29a7ddc))

## [0.12.0](https://github.com/Levieber/my-scratchpad/compare/v0.11.0...v0.12.0) (2026-12-24)


### ⚠ BREAKING CHANGES

* **server:** `DELETE /api/account` needs a JSON body with `current_password`.
* the MCP tools that answered a list answer an object holding it: `scratchpad_history` (`revisions`), `scratchpad_property_history` (`changes`), `scratchpad_activity` (`sessions`), `scratchpad_tags` (`tags`), `scratchpad_properties` (`properties`), `scratchpad_spaces` (`spaces`), `scratchpad_templates` (`templates`), `scratchpad_recurring` (`recurring`), `scratchpad_pins` (`notes`), `scratchpad_views` (`views`), `scratchpad_shares` (`shares`) and `scratchpad_docs` without a page (`pages`).
* a `limit` or `offset` that isn't a whole number (`limit=abc`, `offset=-3`), and a `links` other than `id`, are refused with 400 instead of ignored. The MCP tool `scratchpad_search` answers `{ notes, problems }` instead of a list.
* `GET /api/recurring` answers `problems` (a list) in place of `problem`, says whether each one `runs`, and also lists templates whose schedule can't be read, with `cycle` or `next` null.
* The agent skill now looks features up in the documentation the server serves, so update the server first, then `pad`, then run `pad agent add <name>` for each agent and restart it. Repeat any `--scope` you had given it, since adding an agent again returns it to the default access. This also lets agents with an allowlist use more reading tools without asking; whatever deletes, shares or changes a view still asks. If you copied the skill by hand, copy it again. `/llms.txt` is now a short index: a script or prompt that read the component, formula or search reference from it reads `GET /api/docs/{name}`, `GET /api/components/{name}` or `/openapi.json` instead.

### Features

* a playground in the documentation ([#462](https://github.com/Levieber/my-scratchpad/issues/462)) ([5710f18](https://github.com/Levieber/my-scratchpad/commit/5710f188f05b4e7672a3dc3def29c82db9bcb5e2))
* change your own password ([#484](https://github.com/Levieber/my-scratchpad/issues/484)) ([1d3d30d](https://github.com/Levieber/my-scratchpad/commit/1d3d30d3c77c7d5613e5c8995c5f7f231c702df1))
* give agents a short index and a skill that looks things up ([3823e04](https://github.com/Levieber/my-scratchpad/commit/3823e04cceb82417926393ee467e5c955ac31eb8))
* keep every detail of an error in pad, MCP and Raycast ([a9c32c3](https://github.com/Levieber/my-scratchpad/commit/a9c32c34cd8db5bb0c7636d3117d8be883f41667))
* look up one component's rules, fields and examples by name ([#452](https://github.com/Levieber/my-scratchpad/issues/452)) ([63701ea](https://github.com/Levieber/my-scratchpad/commit/63701eab243b0c129e2bfb34688df096c381cde2))
* name what a goal counts, such as books ([#485](https://github.com/Levieber/my-scratchpad/issues/485)) ([108d747](https://github.com/Levieber/my-scratchpad/commit/108d747e7207587775090276498071e1f78a0f3d))
* **raycast:** append, use templates, save a selection and see a note's history ([#482](https://github.com/Levieber/my-scratchpad/issues/482)) ([c37726a](https://github.com/Levieber/my-scratchpad/commit/c37726a15d9f6f3d03825abac1cb1dc86c6bf852))
* **raycast:** export a copy of the extension that its Store can take ([#481](https://github.com/Levieber/my-scratchpad/issues/481)) ([a4220a7](https://github.com/Levieber/my-scratchpad/commit/a4220a798643f09209d94845b206abca084bc8e3))
* read how to use the scratchpad from the API, pad and MCP ([#453](https://github.com/Levieber/my-scratchpad/issues/453)) ([614917d](https://github.com/Levieber/my-scratchpad/commit/614917dffb2d3acdfdbb689d023ce017a04bbf34))
* say View and Trash everywhere, in the app, pad, MCP and Raycast ([#502](https://github.com/Levieber/my-scratchpad/issues/502)) ([966059a](https://github.com/Levieber/my-scratchpad/commit/966059aba12ef3cf1cbcf7610a458b44a66731a8))
* say what is wrong in a note when it is read or saved ([505eb0a](https://github.com/Levieber/my-scratchpad/commit/505eb0aa5a7a8145c3208c0461815012e41f99c9))
* say what is wrong in a search or a request ([deb8202](https://github.com/Levieber/my-scratchpad/commit/deb8202f9431247b29cdace5079ceef115b651c3))
* **server:** ask for the password before deleting your own account ([3346ffe](https://github.com/Levieber/my-scratchpad/commit/3346ffe6127e604e9ddf80f135558fb8f06bafc6))
* start a new account with notes to try things in ([#471](https://github.com/Levieber/my-scratchpad/issues/471)) ([afd906e](https://github.com/Levieber/my-scratchpad/commit/afd906e87e8b9384690a89b42aa125f16b540969))
* tell every mistake in a note's blocks, with its line ([#464](https://github.com/Levieber/my-scratchpad/issues/464)) ([d29fde4](https://github.com/Levieber/my-scratchpad/commit/d29fde40a0e828d361862826ff439df7eb2713e1))
* tick off a new account's checklist as its person uses it ([#474](https://github.com/Levieber/my-scratchpad/issues/474)) ([10798c0](https://github.com/Levieber/my-scratchpad/commit/10798c058256340f843527af86618587827e1cc9))
* try blocks, formulas and searches on sample notes ([#461](https://github.com/Levieber/my-scratchpad/issues/461)) ([7988b2e](https://github.com/Levieber/my-scratchpad/commit/7988b2e4546c7b0f797b34362a8bb5a586f19460))
* **web:** guide a new account through its first steps on Home ([#476](https://github.com/Levieber/my-scratchpad/issues/476)) ([f35fe3b](https://github.com/Levieber/my-scratchpad/commit/f35fe3b71c31b2b17bab53e5ec1593d89b7a8a85))
* **web:** read and search the documentation in the app ([#458](https://github.com/Levieber/my-scratchpad/issues/458)) ([3944127](https://github.com/Levieber/my-scratchpad/commit/394412775c484d8f3b27bc3e5b9f2e8839b29122))
* **web:** show each component's examples live in its documentation ([#459](https://github.com/Levieber/my-scratchpad/issues/459)) ([fa89677](https://github.com/Levieber/my-scratchpad/commit/fa89677489834bbb6593c1e9d2acc49005b72ced))
* **web:** show every authoring error as the same alert card ([#469](https://github.com/Levieber/my-scratchpad/issues/469)) ([be8f094](https://github.com/Levieber/my-scratchpad/commit/be8f09440022d43d9cb61efa7f6eb76ad3eb25d5))


### Bug Fixes

* keep the playground's sample notes out of the server's database ([#472](https://github.com/Levieber/my-scratchpad/issues/472)) ([7197261](https://github.com/Levieber/my-scratchpad/commit/7197261dd75a64c5649f5ec8344f8e3f5dc6e3b1))
* **pad:** keep the settings Codex adds beside the scratchpad's ([#500](https://github.com/Levieber/my-scratchpad/issues/500)) ([0b7ae87](https://github.com/Levieber/my-scratchpad/commit/0b7ae8741c7f7e31314845e2b2adfc4fc3b0eaf7))
* **pad:** keep the text of a refused edit when the note is edited again ([#499](https://github.com/Levieber/my-scratchpad/issues/499)) ([aa0e5fb](https://github.com/Levieber/my-scratchpad/commit/aa0e5fb6efa6b83ae031efb51bf294dd22b57392))
* **server:** import a repeated pin, and the same file again, without a crash or copies ([#489](https://github.com/Levieber/my-scratchpad/issues/489)) ([34653b2](https://github.com/Levieber/my-scratchpad/commit/34653b2f09e3048294ff81e1efc9ef3e3b888a71))
* **server:** keep a note within the size limit when an edit, a template or a rename writes it ([#501](https://github.com/Levieber/my-scratchpad/issues/501)) ([36b533a](https://github.com/Levieber/my-scratchpad/commit/36b533aa70773ad4bfbdb21b8195f84b1b68e83d))
* **server:** keep links brought in by a brought-in note when undoing a revoked share ([#479](https://github.com/Levieber/my-scratchpad/issues/479)) ([64db14e](https://github.com/Levieber/my-scratchpad/commit/64db14ed81e19fcd13a8031f70898e76ff0b5f39))
* **server:** keep what was just written when an earlier version is restored ([#495](https://github.com/Levieber/my-scratchpad/issues/495)) ([769450f](https://github.com/Levieber/my-scratchpad/commit/769450f49ad961ef5fed64f7ed7e14cacc3ddf84))
* **server:** order imported notes by when they were written, and keep their current text ([#493](https://github.com/Levieber/my-scratchpad/issues/493)) ([ec09fcd](https://github.com/Levieber/my-scratchpad/commit/ec09fcdb86f8ff4126e0620e4cff10027ba82bb3))
* **server:** point searches, forms and recurring notes at an imported note's new id ([#496](https://github.com/Levieber/my-scratchpad/issues/496)) ([0f06b6a](https://github.com/Levieber/my-scratchpad/commit/0f06b6abc63d823901291640ff74c2867068a602))
* **server:** tell a client when a note's page or subpages change ([#494](https://github.com/Levieber/my-scratchpad/issues/494)) ([cd15adc](https://github.com/Levieber/my-scratchpad/commit/cd15adc5fc1f9adb78efaaac3a8a670a19dd6df0))
* **server:** tie a new session to the password it was checked with ([#490](https://github.com/Levieber/my-scratchpad/issues/490)) ([7ba0c0c](https://github.com/Levieber/my-scratchpad/commit/7ba0c0c8003941c0007618a2c79fbd7547437d65))
* **server:** try again soon for each account whose backup failed ([#498](https://github.com/Levieber/my-scratchpad/issues/498)) ([fecba54](https://github.com/Levieber/my-scratchpad/commit/fecba5462750f6756a19d2e549735c4b8612dad0))
* tell mistakes in quoted blocks and nested fields, and cover new ones by test ([#470](https://github.com/Levieber/my-scratchpad/issues/470)) ([0191c67](https://github.com/Levieber/my-scratchpad/commit/0191c673216b3447aa757649da87a545aad529dd))
* **web:** keep each account's unsent edits apart, and send those of every tab ([#497](https://github.com/Levieber/my-scratchpad/issues/497)) ([2c68685](https://github.com/Levieber/my-scratchpad/commit/2c686858f88910216a4c50cd2859f94c5dddd552))
* **web:** keep recording and retrying failures when the clock is set back ([#450](https://github.com/Levieber/my-scratchpad/issues/450)) ([babc1f7](https://github.com/Levieber/my-scratchpad/commit/babc1f76ba337ce5de34f8130ffa34546602e657))
* **web:** show the documentation's examples whole, in a wider page ([#473](https://github.com/Levieber/my-scratchpad/issues/473)) ([66703ac](https://github.com/Levieber/my-scratchpad/commit/66703ac27ca429c3caff9cd163441c5eaf6d8aed))

## [0.11.0](https://github.com/Levieber/my-scratchpad/compare/v0.10.1...v0.11.0) (2026-12-23)


### ⚠ BREAKING CHANGES

* **server:** The API no longer reads `kind` in the body of `POST /api/notes` and `PATCH /api/notes/{id}`, nor `?kind=` on lists, counts and exports. Send the tag `reference` instead of `kind: "reference"`, `?tag=reference` instead of `?kind=reference`, and `?q=-%23reference` instead of `?kind=note`. Searches and saved views with `kind:` and existing archives keep working.

### Features

* **clients:** show the id of a request the server failed ([#427](https://github.com/Levieber/my-scratchpad/issues/427)) ([0707142](https://github.com/Levieber/my-scratchpad/commit/070714203e648d4c89b1957fceb5f34c3e1fd660))
* keep the secret of new share and invite links after the hash ([#441](https://github.com/Levieber/my-scratchpad/issues/441)) ([a173dea](https://github.com/Levieber/my-scratchpad/commit/a173dea342a4e240fbda1fbb27cbb9c16bc06402))
* mark older share links and renew one with a new secret ([#442](https://github.com/Levieber/my-scratchpad/issues/442)) ([3c39bfd](https://github.com/Levieber/my-scratchpad/commit/3c39bfd556f8e85d258075372583d7579196701a))
* name the command or tool behind each request, and show the request id in errors ([#424](https://github.com/Levieber/my-scratchpad/issues/424)) ([9086128](https://github.com/Levieber/my-scratchpad/commit/90861283edf3aa46583f00539d84f4a1d5ef4371))
* send a share or invite link's secret to the api in a header ([#437](https://github.com/Levieber/my-scratchpad/issues/437)) ([20cf94d](https://github.com/Levieber/my-scratchpad/commit/20cf94dfdd4be2ead7dc7be97d4c8dd5be0fa9da))
* **server:** ignore the retired kind in api requests ([c00d6ed](https://github.com/Levieber/my-scratchpad/commit/c00d6edef38117b1458c5d60f2ca7f03d9d60475))
* **server:** log each background job, and summarize the logs of a period ([#426](https://github.com/Levieber/my-scratchpad/issues/426)) ([9268992](https://github.com/Levieber/my-scratchpad/commit/92689926e40e210ab1f1fde7b73d8eb3024486d9))
* **server:** log the route, error, client and database time of each request ([#423](https://github.com/Levieber/my-scratchpad/issues/423)) ([6dc54e0](https://github.com/Levieber/my-scratchpad/commit/6dc54e062cf0389a780520facba250bf6e5d5c8e))
* **server:** say which rule a refused request broke, so any client can explain it in its own words ([#416](https://github.com/Levieber/my-scratchpad/issues/416)) ([998362f](https://github.com/Levieber/my-scratchpad/commit/998362f44d4761ef2a78156e46c9a12d390653d2))
* **web:** show mistakes in a form in the app's language ([#418](https://github.com/Levieber/my-scratchpad/issues/418)) ([b4436aa](https://github.com/Levieber/my-scratchpad/commit/b4436aa1945f9ecfd27b4d841da1bc51549674ab))


### Bug Fixes

* **server:** describe every view option in the api description ([#430](https://github.com/Levieber/my-scratchpad/issues/430)) ([8290142](https://github.com/Levieber/my-scratchpad/commit/8290142645535bbc91fdd49c8228e59dead90fed))
* **server:** name the options of a view that have the wrong shape ([#419](https://github.com/Levieber/my-scratchpad/issues/419)) ([53120f8](https://github.com/Levieber/my-scratchpad/commit/53120f87ad4f81c62750ee4d1b1f310ed1c07882))
* **web:** center badge text and give the rail more room ([#412](https://github.com/Levieber/my-scratchpad/issues/412)) ([e94e962](https://github.com/Levieber/my-scratchpad/commit/e94e962e0473f5867b25b949de99b6da28023ffd))
* **web:** say what went wrong when a proxy or the browser fails a request ([#415](https://github.com/Levieber/my-scratchpad/issues/415)) ([f89c8c7](https://github.com/Levieber/my-scratchpad/commit/f89c8c757bae03a0f5a37d811e8981f9bd3bc020))
* **web:** scroll to a note's headings and footnotes without losing the share link ([#443](https://github.com/Levieber/my-scratchpad/issues/443)) ([f904237](https://github.com/Levieber/my-scratchpad/commit/f9042377ebe8a1f7e31c8348c4d3eff099548fa5))
* **web:** show a total's or history's error once, in its card ([#422](https://github.com/Levieber/my-scratchpad/issues/422)) ([4cd9cb3](https://github.com/Levieber/my-scratchpad/commit/4cd9cb390c9df5b3f376eb295d150e0d44c5b7fe))
* **web:** show errors from using the app in its language, and errors in hand-written blocks and formulas in English ([#420](https://github.com/Levieber/my-scratchpad/issues/420)) ([6a8c999](https://github.com/Levieber/my-scratchpad/commit/6a8c999719c1ea059c88c60d7098f23bd1cfd6c7))

## [0.10.1](https://github.com/Levieber/my-scratchpad/compare/v0.10.0...v0.10.1) (2026-12-22)


### Bug Fixes

* **server:** count sign-in attempts before checking the password ([#406](https://github.com/Levieber/my-scratchpad/issues/406)) ([e0f15a4](https://github.com/Levieber/my-scratchpad/commit/e0f15a4722558a7edf7d50c13d4ca5b482350f1c))
* **web:** show the whole letter in cut chip and select labels ([#393](https://github.com/Levieber/my-scratchpad/issues/393)) ([5679a6e](https://github.com/Levieber/my-scratchpad/commit/5679a6ec3943e72ea2baf32cecb3a7d2e1cd8bbe))

## [0.10.0](https://github.com/Levieber/my-scratchpad/compare/v0.9.0...v0.10.0) (2026-12-22)


### Features

* **apps:** raycast extension that signs in with oauth ([#373](https://github.com/Levieber/my-scratchpad/issues/373)) ([6ce6675](https://github.com/Levieber/my-scratchpad/commit/6ce6675e98dfc8525c5c0b9d9f2d282a0bf680a1))
* **oauth:** allow non-loopback apps to pre-select human author on consent ([#369](https://github.com/Levieber/my-scratchpad/issues/369)) ([3292714](https://github.com/Levieber/my-scratchpad/commit/3292714339b2d50017e500ca67f02095f698863a))
* **oauth:** let each account manage trusted redirect URIs ([#371](https://github.com/Levieber/my-scratchpad/issues/371)) ([013396b](https://github.com/Levieber/my-scratchpad/commit/013396b58ef72e6b4d64f8a079302ca5d3a552c8))
* **web:** consent screen says it's done when an app takes the answer itself ([#375](https://github.com/Levieber/my-scratchpad/issues/375)) ([b96b2ae](https://github.com/Levieber/my-scratchpad/commit/b96b2ae97a8966aca15406dfe723cc921547e52d))


### Bug Fixes

* **build:** disable aot on split server executables ([#388](https://github.com/Levieber/my-scratchpad/issues/388)) ([f4b932f](https://github.com/Levieber/my-scratchpad/commit/f4b932fd1b0ca059d1afa923ac7557bbdebc7ac1))
* **cli:** cache update notice and improve pad update output ([#390](https://github.com/Levieber/my-scratchpad/issues/390)) ([2dd57f5](https://github.com/Levieber/my-scratchpad/commit/2dd57f5be995b36e848b2ec148c9987d6f0f9559))
* **web:** prevent confirm dialog buttons from overflowing ([#372](https://github.com/Levieber/my-scratchpad/issues/372)) ([9fd7bfc](https://github.com/Levieber/my-scratchpad/commit/9fd7bfc18c514e3da5816dfefbade1ecc89bc3ff))


### Performance

* **build:** enable trim and aot compilation with zero warnings ([#382](https://github.com/Levieber/my-scratchpad/issues/382)) ([b11d79b](https://github.com/Levieber/my-scratchpad/commit/b11d79ba46fb97e701d799ae862d73a82c2d77b4))

## [0.9.0](https://github.com/Levieber/my-scratchpad/compare/v0.8.2...v0.9.0) (2026-12-21)


### ⚠ BREAKING CHANGES

* **backups:** Replaced the instance-wide `backups:read:all` scope with `backups:read:self` (list and download only your own backups) and `backups:write:all` (admin-only trigger returning aggregate stats). Export & import moved from Settings to Account & access › Data & backups (`/account/backups`). Upgrade `pad` and re-issue any personal access token or OAuth grant that relied on `backups:read:all`.
* Replaces `.railway/` with unified Alchemy IaC (`.infra/`) covering both Railway (`publicDomain: false`, custom domain only) and Cloudflare (proxied DNS, WAF, rate limits, edge cache rules). Adds opt-in `PAD_TRUST_CF_PROXY`, reads the right-most `X-Forwarded-For` hop, masks IPv6 rate-limit keys to `/64`, sends hardened security headers across API/pages/static responses (HSTS without `includeSubDomains` on non-loopback HTTPS, `nosniff`, `no-referrer`, `Permissions-Policy`, `COOP`, `CORP` with `/.well-known/` exempted, `X-Frame-Options: DENY`, API CSP), defaults authenticated `/api/*` responses to `Cache-Control: private, no-store`, and retires the temporary `pad-token` `localStorage` wipe.
* The `PAD_TOKEN` server environment variable and global super-admin bearer token are removed completely. The server now always requires account authentication (first-run setup logs a one-time setup token on boot, or honors optional `PAD_SETUP_TOKEN`). Sessions, OAuth tokens/codes/secrets, and personal access tokens (`padpat_...`) are hashed with plain SHA-256 instead of HMAC(`PAD_TOKEN`), which invalidates pre-cutover browser sessions and OAuth grants once on upgrade: sign in again with your username/password, reconnect `pad login` / MCP apps, and create scoped personal access tokens with `pad token create` or Account & access › Access tokens for scripts/webhooks. Groups account, devices, connected apps, tokens, and admin user/invite/role management under `/account/*` with collapsible role permissions. Adds migration `0023.personal_tokens`.
* OAuth 2.1 grants now hold at most the owning user's current role scopes (`grant.scopes ∩ role.scopes`) at consent, on every API request, on `/api/oauth/grant`, in `/api/oauth/grants`, and on token refresh. Demoting a role immediately narrows existing grants. Moving a user from a separate single-user instance requires exporting JSON (`pad export`), importing under their new account (`pad import`), and reconnecting `pad login` / MCP clients.
* `POST /api/session` no longer accepts `{ "token": "..." }`. Sign in with `{ "username", "password" }` instead. On first boot of an unconfigured instance, the server generates a one-time setup token and logs it once (or accepts `PAD_SETUP_TOKEN` if set); use it on the setup screen (`POST /api/auth/setup`) to claim the initial `admin` account. Adds migration `0021.auth_and_invites`.

### Features

* add account exit and admin removal with immediate backup deletion ([#348](https://github.com/Levieber/my-scratchpad/issues/348)) ([5c60ff4](https://github.com/Levieber/my-scratchpad/commit/5c60ff4a67e0dd52950b723ae771954d0d9ba505))
* **backups:** isolate user backups, add manual trigger and Data & backups page ([510c5ad](https://github.com/Levieber/my-scratchpad/commit/510c5ad9efcd736ad93d75f604f62be7d00b5e2c))
* cap and enforce OAuth grants against the owner's current role scopes ([e6d1a87](https://github.com/Levieber/my-scratchpad/commit/e6d1a874f47fba6e9308510394fd3282dde9b40b))
* replace PAD_TOKEN with personal access tokens and unified Account & access UI ([b8bbc88](https://github.com/Levieber/my-scratchpad/commit/b8bbc889ed8f5c150e69b46db1f6aa4d0548df02))
* serve behind Cloudflare with unified Alchemy IaC, hardened proxy IP keys, and security headers ([2c06e3d](https://github.com/Levieber/my-scratchpad/commit/2c06e3d3f932a464d9616e946444a72b97268bb8))
* **server:** add users, rankable roles, store.forUser, and per-user backups ([#333](https://github.com/Levieber/my-scratchpad/issues/333)) ([ea798d9](https://github.com/Levieber/my-scratchpad/commit/ea798d96cce8ad515c91df13363d681c072fea65))
* **server:** refuse cross-site cookie writes and cap request bodies by default ([#364](https://github.com/Levieber/my-scratchpad/issues/364)) ([c1b1327](https://github.com/Levieber/my-scratchpad/commit/c1b1327b0f0b65166d720c26bda7e9bbced06db3))
* username/password sign-in, first-run setup, invites, and /users page ([be38c13](https://github.com/Levieber/my-scratchpad/commit/be38c13faa0a59bad7bbe76a1cb477dfd78f08a2))


### Bug Fixes

* **auth:** show field rules and translate credential validation errors ([#360](https://github.com/Levieber/my-scratchpad/issues/360)) ([7ac1c3b](https://github.com/Levieber/my-scratchpad/commit/7ac1c3b994ffaca27a84e97b6244d68b73606bad))
* **infra:** create Railway TXT verification DNS record in Alchemy ([#365](https://github.com/Levieber/my-scratchpad/issues/365)) ([271b888](https://github.com/Levieber/my-scratchpad/commit/271b8888996d52649dc5fe89e4190d64dedc9bd8))
* **server:** preserve activity write order and batch bulk e2e creates ([#340](https://github.com/Levieber/my-scratchpad/issues/340)) ([171ca0b](https://github.com/Levieber/my-scratchpad/commit/171ca0b1bb1de3592cc194d5166132befc7f8228))
* **web:** collapse large OAuth consent permission requests with group chips ([#367](https://github.com/Levieber/my-scratchpad/issues/367)) ([74ac67f](https://github.com/Levieber/my-scratchpad/commit/74ac67f6275af03ec34a3d7413a9be1d3eeb37bb))
* **web:** prevent skipToken query key collisions from triggering Retry notice ([#362](https://github.com/Levieber/my-scratchpad/issues/362)) ([7f737c2](https://github.com/Levieber/my-scratchpad/commit/7f737c2ba28eb40ca405ad160bd0469f77716955))

## [0.8.2](https://github.com/Levieber/my-scratchpad/compare/v0.8.1...v0.8.2) (2026-12-19)


### Bug Fixes

* **agents:** remove progress log note instruction ([#331](https://github.com/Levieber/my-scratchpad/issues/331)) ([efc95a3](https://github.com/Levieber/my-scratchpad/commit/efc95a34a4f94de8b9bb8e7c9af60bd636f905c4))

## [0.8.1](https://github.com/Levieber/my-scratchpad/compare/v0.8.0...v0.8.1) (2026-12-19)


### Features

* **cli:** set up a coding agent with the released pad ([b065cef](https://github.com/Levieber/my-scratchpad/commit/b065cef3ff9097d4d1d5ca5210cd22b8cab6abe7))


### Bug Fixes

* **cli:** send a saved token only to its own server, and read no .env where pad runs ([b065cef](https://github.com/Levieber/my-scratchpad/commit/b065cef3ff9097d4d1d5ca5210cd22b8cab6abe7))

## [0.8.0](https://github.com/Levieber/my-scratchpad/compare/v0.7.0...v0.8.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* a coding agent set up with `bun run setup --agent` writes as the author approved for it and no longer reads `PAD_AUTHOR` from its shell. Update the checkout and run `bun run setup --agent <name>` again: it rebuilds `pad`, asks for one new approval and sets `PAD_AGENT`; from then on the agent's MCP server and its `pad` share that sign-in. A downloaded `pad` gets this with `pad update`. Claude Code's new writes are by `claude`; `author:claude` still finds the older ones. In a search, `client:`, `caller:` and `model:` are now operators.
* **mcp:** The remote MCP server is now at `https://<your domain>/mcp`, on the same origin as the API, instead of its own domain. Remote MCP connectors (Claude, ChatGPT…) approved before this release stop working: remove each and add it again with the new URL, which sends you to the API's consent screen (sign in to the PWA first). The separate MCP domain (Railway: the one targeting port 7778), `PAD_MCP_URL` and `PAD_MCP_PORT` are gone; delete the domain. Running the MCP server alone (`bun src/mcp-http.ts`, `start:mcp`) is removed: use `bun run start:services`. They then appear in Settings › Connected apps and can be disconnected one by one. `PAD_OAUTH_SECRET` is no longer read. `PAD_OAUTH_REDIRECTS` is unchanged but now applies at the API. `pad login <url>` signs in through the browser and no longer takes a positional token (`--token-stdin` or `PAD_TOKEN` for scripts and SSH), as in the previous release.
* **cli:** `pad login <url> <token>` is no longer accepted, since a token on the command line is kept in shell history and shown by `ps`. Run `pad login <url>` and approve in the browser, or `echo "$TOKEN" | pad login <url> --token-stdin` over SSH and in scripts. `PAD_TOKEN` keeps working as before and overrides the sign-in. A server needs the OAuth sign-in from this release's server (a server with no `PAD_TOKEN` is used as it is).
* browsers that were signed in are asked for the token once after upgrading. Nothing to change on the server.

### Features

* **cli:** each local coding agent signs in with its own narrow OAuth grant ([#323](https://github.com/Levieber/my-scratchpad/issues/323)) ([5d864bc](https://github.com/Levieber/my-scratchpad/commit/5d864bca2672357c112376a8f91ce37a98cc51c9))
* **cli:** pad login signs in through the browser ([61e1f58](https://github.com/Levieber/my-scratchpad/commit/61e1f58d491d91d011b063d150a385b12a946577))
* each write says which client, program and model it came from ([ca28c2d](https://github.com/Levieber/my-scratchpad/commit/ca28c2d641bd13653fb46390c21117266c7fcb6b))
* **mcp:** the remote MCP server signs in through the API's OAuth server ([344807d](https://github.com/Levieber/my-scratchpad/commit/344807d06f21a8b6894da93ac2231de226584751))
* **server:** every route declares the scope it needs ([#311](https://github.com/Levieber/my-scratchpad/issues/311)) ([4a95ad8](https://github.com/Levieber/my-scratchpad/commit/4a95ad82fb21febf8f372e242e36642a9d6ff0fa))
* **server:** the API signs apps in with OAuth 2.1 ([#318](https://github.com/Levieber/my-scratchpad/issues/318)) ([2c0043f](https://github.com/Levieber/my-scratchpad/commit/2c0043f7029f7363a84fa8efeb639123d75b3295))
* sign in on a screen of its own ([3e31dd5](https://github.com/Levieber/my-scratchpad/commit/3e31dd5d2f25ce9e270820e9f6a3e97f943b7af4))
* **web:** a wait over dimmed notes shows a badge and a bar in the page's chrome ([#315](https://github.com/Levieber/my-scratchpad/issues/315)) ([1803fbd](https://github.com/Levieber/my-scratchpad/commit/1803fbd21a8b78802f25a44cfb0eaf4607a2e645))
* **web:** actions show that they are working and that they worked ([#309](https://github.com/Levieber/my-scratchpad/issues/309)) ([0e32c24](https://github.com/Levieber/my-scratchpad/commit/0e32c24942728c0f2fc46d9e6406f6458964f860))
* **web:** an open note has its own address, /notes/:id ([#316](https://github.com/Levieber/my-scratchpad/issues/316)) ([5912df3](https://github.com/Levieber/my-scratchpad/commit/5912df399c8f2841fd9c51e936eb5c0915b44105))
* **web:** loading states match the frame, and the first load has one ([#313](https://github.com/Levieber/my-scratchpad/issues/313)) ([25b9bdb](https://github.com/Levieber/my-scratchpad/commit/25b9bdbf023c86021de5f91ef7a37da694ebd55d))
* **web:** opening a note is a busy state, on the screen it came from or the note's own frame ([#317](https://github.com/Levieber/my-scratchpad/issues/317)) ([3c7ebff](https://github.com/Levieber/my-scratchpad/commit/3c7ebffa832c5c3be5bd0091ebc5d90cf1876b1d))
* **web:** paint cached screens as stale on reopen ([#308](https://github.com/Levieber/my-scratchpad/issues/308)) ([92162fb](https://github.com/Levieber/my-scratchpad/commit/92162fbfd9b3f593742fa8de318a7bf51e47f697))
* **web:** the first load shows a fading logo that fades into the app ([#314](https://github.com/Levieber/my-scratchpad/issues/314)) ([e199bc0](https://github.com/Levieber/my-scratchpad/commit/e199bc0d84966227982c05c31056924b4466d5d6))
* **web:** Undo and Restore this version say they are working ([#310](https://github.com/Levieber/my-scratchpad/issues/310)) ([57cc830](https://github.com/Levieber/my-scratchpad/commit/57cc830a62ec2e498e93dead862fd8f19c6ecd0a))


### Bug Fixes

* **web:** a missing page or a crash never leaves a blank screen ([#307](https://github.com/Levieber/my-scratchpad/issues/307)) ([40f746e](https://github.com/Levieber/my-scratchpad/commit/40f746e87e8600ed7eafb9a85d0fc900340624bd))
* **web:** lazy pages show a loading state while their code downloads ([#312](https://github.com/Levieber/my-scratchpad/issues/312)) ([4f83b34](https://github.com/Levieber/my-scratchpad/commit/4f83b34c86ed4be7e1862a0146612ed349765392))
* **web:** mark old notes as stale while a new sort or search loads ([#306](https://github.com/Levieber/my-scratchpad/issues/306)) ([5361b77](https://github.com/Levieber/my-scratchpad/commit/5361b7726cbd3f2c9716b895a7d6ba56552a2380))
* **web:** say a failed load failed, with a Retry ([#305](https://github.com/Levieber/my-scratchpad/issues/305)) ([32ff6b0](https://github.com/Levieber/my-scratchpad/commit/32ff6b09e96edcd85a809544ab0c2d20e974c200))
* **web:** say a screen is loading, never that it is empty ([#304](https://github.com/Levieber/my-scratchpad/issues/304)) ([6100249](https://github.com/Levieber/my-scratchpad/commit/6100249230b7d04dbeaddb036d5ea80fab5deb83))

## [0.7.0](https://github.com/Levieber/my-scratchpad/compare/v0.6.0...v0.7.0) (2026-12-17)


### ⚠ BREAKING CHANGES

* **web:** each browser signs in once after upgrading; pad and MCP keep working. Rotate PAD_TOKEN, as earlier builds kept it in the browser (docs/self-hosting.md, "Change the token").

### Bug Fixes

* **web:** ask for nothing that takes a session while signed out ([#295](https://github.com/Levieber/my-scratchpad/issues/295)) ([713bfbc](https://github.com/Levieber/my-scratchpad/commit/713bfbc79ee08eba8593670aae7aec873ae21ce8))
* **web:** sign in with a session instead of keeping PAD_TOKEN ([09e9d40](https://github.com/Levieber/my-scratchpad/commit/09e9d40c7591603466478025cce5144c584b6ed9))

## [0.6.0](https://github.com/Levieber/my-scratchpad/compare/v0.5.0...v0.6.0) (2026-12-17)


### Features

* **cli:** list the scheduled backups with pad backups ([#285](https://github.com/Levieber/my-scratchpad/issues/285)) ([d5b6a85](https://github.com/Levieber/my-scratchpad/commit/d5b6a85408c0b4782fe644ab98c44266b971446e))
* **mcp:** offset on scratchpad_search and client id on scratchpad_create ([#263](https://github.com/Levieber/my-scratchpad/issues/263)) ([776dec8](https://github.com/Levieber/my-scratchpad/commit/776dec8e5e207193e53c6ec307ea6f27146dfc5f))
* new notes from kind:template notes with date and time placeholders ([#256](https://github.com/Levieber/my-scratchpad/issues/256)) ([f85e0d2](https://github.com/Levieber/my-scratchpad/commit/f85e0d2d5cec5a9b0b46e73dd342bb31559a246f))
* pad-chart draws bars or a line over totals and property history ([#277](https://github.com/Levieber/my-scratchpad/issues/277)) ([4d46954](https://github.com/Levieber/my-scratchpad/commit/4d46954baea1e32165008b4d64ae99663829d6ce))
* pad-history shows how a property changed over a note's revisions ([#275](https://github.com/Levieber/my-scratchpad/issues/275)) ([57824e5](https://github.com/Levieber/my-scratchpad/commit/57824e57e10f8f1b017c1e5bad581479298cc4ee))
* read property history in formulas ([#286](https://github.com/Levieber/my-scratchpad/issues/286)) ([69b738c](https://github.com/Levieber/my-scratchpad/commit/69b738c76383f24d8766a75b5380f5f971a488c6))
* running_sum balances, and tables that stack or scroll on a phone ([#278](https://github.com/Levieber/my-scratchpad/issues/278)) ([ed42647](https://github.com/Levieber/my-scratchpad/commit/ed426478981c5059e1d8ee693ec5affcfe9b2b7e))
* **server:** recurring notes made on a schedule from template notes ([#260](https://github.com/Levieber/my-scratchpad/issues/260)) ([a94b42c](https://github.com/Levieber/my-scratchpad/commit/a94b42c31d0f73a00ae062367ae5573177ad2ac2))
* typed inputs in a note and per-note formulas in views ([#254](https://github.com/Levieber/my-scratchpad/issues/254)) ([78e38c8](https://github.com/Levieber/my-scratchpad/commit/78e38c8df8cd56c9f12ce0c213098d07e3404b88))
* **web:** pad-progress goals with a bar, both values and the percentage ([#259](https://github.com/Levieber/my-scratchpad/issues/259)) ([a90cf98](https://github.com/Levieber/my-scratchpad/commit/a90cf98be0982bbfb7335c9b0bfa028c3e4e8f20))


### Bug Fixes

* prevent editor outer page scroll and add video capture skill ([#264](https://github.com/Levieber/my-scratchpad/issues/264)) ([968c5ac](https://github.com/Levieber/my-scratchpad/commit/968c5aca4beb617eb6fa78bf9e67a6fbe76abe38))
* recover soft-deleted sync edits and add inline conflict resolution ([#274](https://github.com/Levieber/my-scratchpad/issues/274)) ([2a8dd28](https://github.com/Levieber/my-scratchpad/commit/2a8dd283e399a0a8d9923a96a6704857d29e2615))
* **test:** flaky updated sort and port race in the MCP HTTP tests ([#258](https://github.com/Levieber/my-scratchpad/issues/258)) ([e5c0f2a](https://github.com/Levieber/my-scratchpad/commit/e5c0f2ab85b6a2a500f125adf9d04551b4de98bc))

## [0.5.0](https://github.com/Levieber/my-scratchpad/compare/v0.4.0...v0.5.0) (2026-12-15)


### ⚠ BREAKING CHANGES

* a Space is a note tagged kind:space, not #space ([#251](https://github.com/Levieber/my-scratchpad/issues/251))
* sort views and searches by a column or a property in every layout ([#250](https://github.com/Levieber/my-scratchpad/issues/250))

### Features

* a Space is a note tagged kind:space, not #space ([#251](https://github.com/Levieber/my-scratchpad/issues/251)) ([ecdeacb](https://github.com/Levieber/my-scratchpad/commit/ecdeacbf8daab8332dd3ae5d5203fc64d5550449))
* a table view chooses its fixed columns ([#242](https://github.com/Levieber/my-scratchpad/issues/242)) ([9127371](https://github.com/Levieber/my-scratchpad/commit/9127371271d24162db094a482d0c866e6a39d0e4))
* compose note pages from TOML components ([#238](https://github.com/Levieber/my-scratchpad/issues/238)) ([467a24a](https://github.com/Levieber/my-scratchpad/commit/467a24a7f7e405618faf3cdf95f15c223b8ac8b8))
* filter and sort properties by absolute value ([#248](https://github.com/Levieber/my-scratchpad/issues/248)) ([c606ce8](https://github.com/Levieber/my-scratchpad/commit/c606ce855a0fd47462b567aa438c78f6efa164bb))
* forms in notes turn each answer into a note ([#246](https://github.com/Levieber/my-scratchpad/issues/246)) ([d0e6b3d](https://github.com/Levieber/my-scratchpad/commit/d0e6b3da0d104587e8d22fbeb691f8c581a458b2))
* notes under a kind:records page stay out of everyday lists ([#252](https://github.com/Levieber/my-scratchpad/issues/252)) ([1fa161c](https://github.com/Levieber/my-scratchpad/commit/1fa161cfb333a19564557328f27302f1ebae4a1e))
* **server:** shared pages send no searches and only the tags a view displays ([#253](https://github.com/Levieber/my-scratchpad/issues/253)) ([2d90005](https://github.com/Levieber/my-scratchpad/commit/2d900057738436b94b5c0ddd5a923e406905cf33))
* sort views and searches by a column or a property in every layout ([#250](https://github.com/Levieber/my-scratchpad/issues/250)) ([7f2c6f6](https://github.com/Levieber/my-scratchpad/commit/7f2c6f6c6f8589434387371d5aee5793e2c6cd75))
* totals in views, written as formulas ([#245](https://github.com/Levieber/my-scratchpad/issues/245)) ([098eb24](https://github.com/Levieber/my-scratchpad/commit/098eb2464705bd9bc053f6facdd871e384298c96))
* views show the properties they choose and highlight values by rules ([#241](https://github.com/Levieber/my-scratchpad/issues/241)) ([6fca31e](https://github.com/Levieber/my-scratchpad/commit/6fca31ebc89da5b5cb250c07a15d6bc7e0dadc38))
* **web:** insert a form by picking the page it adds to ([#247](https://github.com/Levieber/my-scratchpad/issues/247)) ([6d98921](https://github.com/Levieber/my-scratchpad/commit/6d9892120980a5c308f41ca40235e8d6ea5ab84f))


### Bug Fixes

* **web:** even badges, wider board cards and readable Agents sheets ([#243](https://github.com/Levieber/my-scratchpad/issues/243)) ([fde6cb5](https://github.com/Levieber/my-scratchpad/commit/fde6cb56b027037e49b6fabfaa00563592c8b655))

## [0.4.0](https://github.com/Levieber/my-scratchpad/compare/v0.3.0...v0.4.0) (2026-12-14)


### Features

* import failures readable in the chosen language ([#230](https://github.com/Levieber/my-scratchpad/issues/230)) ([6e58c38](https://github.com/Levieber/my-scratchpad/commit/6e58c380be26cfdd3b5ed7c98c6ed259891df470))
* **web:** a note's properties as typed fields in a drawer ([#208](https://github.com/Levieber/my-scratchpad/issues/208)) ([de5c7c5](https://github.com/Levieber/my-scratchpad/commit/de5c7c5235739139648900424442982385e1da1a))
* **web:** add right-click context menu on notes, saved views and rail pages ([#217](https://github.com/Levieber/my-scratchpad/issues/217)) ([135df5b](https://github.com/Levieber/my-scratchpad/commit/135df5be7de0e544c5fc4fa508b9b2fb9c7e3da2))
* **web:** dev-only workbench for design-layer components and prototypes ([#212](https://github.com/Levieber/my-scratchpad/issues/212)) ([f7682ed](https://github.com/Levieber/my-scratchpad/commit/f7682edd1ee8e0191759109175275857984f86ed))
* **web:** indent and unindent lines in the note editor ([#219](https://github.com/Levieber/my-scratchpad/issues/219)) ([6841397](https://github.com/Levieber/my-scratchpad/commit/684139777239ace9223988e10b60239cd022ab29))
* **web:** standardize design-layer pickers, calendar navigation and combobox behaviour ([#214](https://github.com/Levieber/my-scratchpad/issues/214)) ([cd50e59](https://github.com/Levieber/my-scratchpad/commit/cd50e599161150f02d6964c6b4ee5c598735eba4))
* **web:** the PWA in English and Portuguese ([#227](https://github.com/Levieber/my-scratchpad/issues/227)) ([9021840](https://github.com/Levieber/my-scratchpad/commit/9021840271568b103bb74612c36879e9266ed996))


### Bug Fixes

* pad and MCP give up on a server that never answers ([#226](https://github.com/Levieber/my-scratchpad/issues/226)) ([82fc391](https://github.com/Levieber/my-scratchpad/commit/82fc3916820ae46d96f0c1407c9ec84553a87e61))
* **web:** a note started from a missing link takes its text as title ([#228](https://github.com/Levieber/my-scratchpad/issues/228)) ([2fcc49b](https://github.com/Levieber/my-scratchpad/commit/2fcc49bc0379cb11df862258cccefe24426b3501))
* **web:** keep the focus ring with the arrow keys in pickers and the calendar ([#221](https://github.com/Levieber/my-scratchpad/issues/221)) ([b429f9d](https://github.com/Levieber/my-scratchpad/commit/b429f9dcaf1880585f8366ee5a29aa68fbd2cb2e))
* **web:** treat lines in a code fence as code when indenting ([#222](https://github.com/Levieber/my-scratchpad/issues/222)) ([293303b](https://github.com/Levieber/my-scratchpad/commit/293303b1ff5e76238a3a541324ef860b0dbb641c))
* **web:** undo takes back Tab, Enter and toolbar edits in the editor ([#223](https://github.com/Levieber/my-scratchpad/issues/223)) ([33f074c](https://github.com/Levieber/my-scratchpad/commit/33f074c39a9e8d6b0db1202ba85716c620257dd6))

## [0.3.0](https://github.com/Levieber/my-scratchpad/compare/v0.2.0...v0.3.0) (2026-12-13)


### Features

* compare and sort notes by properties in prefixed tags ([#200](https://github.com/Levieber/my-scratchpad/issues/200)) ([99501b8](https://github.com/Levieber/my-scratchpad/commit/99501b82986684ce902d1e3ca457f299131a8c8f))
* links by id from the picker and MCP ([#175](https://github.com/Levieber/my-scratchpad/issues/175)) ([731dfe4](https://github.com/Levieber/my-scratchpad/commit/731dfe4650e0bc29728fbad0b65f55da2486ca24))


### Bug Fixes

* the open note in its own [[ list, and # marks in Space descriptions ([#177](https://github.com/Levieber/my-scratchpad/issues/177)) ([de088cb](https://github.com/Levieber/my-scratchpad/commit/de088cbe73d0a96b2b41615c7998c7c871d9e94c))

## [0.2.0](https://github.com/Levieber/my-scratchpad/compare/v0.1.0...v0.2.0) (2026-12-11)


### Features

* releases with a changelog, and pad for Windows, macOS and Linux ([#172](https://github.com/Levieber/my-scratchpad/issues/172)) ([97973da](https://github.com/Levieber/my-scratchpad/commit/97973dabc41ab3e2635aa65fdd137fdc73b388fe))


### Bug Fixes

* **ci:** leave release-please's manifest to release-please ([#174](https://github.com/Levieber/my-scratchpad/issues/174)) ([76cf7f2](https://github.com/Levieber/my-scratchpad/commit/76cf7f2ffda611369b068fe1498ebac6bea86497))
