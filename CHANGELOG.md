# Changelog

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
