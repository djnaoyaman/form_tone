# FORM / TONE

音・形・数のつながりを、自分の手と耳で確かめる小さな実験室です。静的HTML・CSS・JavaScriptで動作し、音はWeb Audio APIで合成します。

- 公開先　https://djnaoyaman.github.io/form_tone/
- リポジトリ　https://github.com/djnaoyaman/form_tone
- MINA　https://djnaoyaman.github.io/
- 採用デザイン　A / GALLERY
- 採用ロゴ　09 / Three Shapes（三角・円・四角）

## 編集とビルド

Python 3の標準ライブラリだけで再生成できます。npmや外部ビルドサービスは不要です。

```sh
python3 design-src/build-designs.py
```

本文の元データは `design-src/base.html`、ヒーローは `design-src/a-hero.html`、大きな導入文は `design-src/a-manifesto.html` です。採用サイトの見た目は `docs/brand.css` と `docs/designs/a-exhibits.css`、操作と音は `docs/app.js`、地形とスクロール表現は `docs/terrain.js` で編集します。

ビルドは `docs/index.html` とデザイン各案を生成し、全HTMLのcanonical、`robots.txt`、`sitemap.xml` も更新します。CSS・JavaScript・画像は `docs/` にあるものをそのまま配信します。

音声スクリプトのURLには内容から生成したハッシュを付けています。修正後に古いJavaScriptがキャッシュから読み込まれることを防ぎます。

## 音の再生

音は図形や再生ボタンを押したときだけ鳴ります。ヘッダーの「音 OFF」を押してオンにすると、440 Hzの短い確認音を鳴らします。再度押すと、予約された音も含めて停止します。

iPhoneなどAudio Session APIに対応する環境では、ユーザー操作の中で`playback`を指定してからAudioContextを作成・再開します。Web Audioの既定のambient出力が消音設定に従う問題への対策です。[WebKitの開発者コメント](https://bugs.webkit.org/show_bug.cgi?id=251532#c6)を参照しています。非対応ブラウザでは通常のWeb Audioを使います。

OSによる中断、閉じられたAudioContext、再開待ちのタイムアウトにも対応します。画面を離れたときは停止し、戻った後の次のタップで再開します。

音声の回帰テストはNode.jsの標準機能で実行できます。停止中の再開、遅れて完了する処理、API非対応などを検査します。端末のスピーカーからの出音は実機での確認が必要です。

```sh
node --test tests/audio.test.mjs
```

## ローカルでの確認

ローカルで確認する場合は、次のコマンドで `docs/` を配信します。

```sh
python3 -m http.server 8000 --directory docs
```

## GitHub Pages

`main` ブランチへファイルを置き、リポジトリの **Settings → Pages** で **Deploy from a branch**、**main /docs** を選びます。GitHub Actionsのワークフローは使いません。

公開対象は `docs/` です。`.nojekyll` を同梱し、サイト内の画像・CSS・JavaScriptはプロジェクト配下で解決できる相対パスにしています。`sitemap.xml` の各URLは上記の公開先に統一しています。

## 残している資料

| 場所 | 内容 |
| --- | --- |
| `docs/` | 採用サイトと配信用ファイル |
| `docs/logos/` | 20案のロゴ画像と選択ページ |
| `docs/assets/formtone-09.png` | 採用した09案のロゴ |
| `docs/designs/` | A・B・Cの比較記録 |
| `docs/original.html` | 最初の構成 |
| `design-src/` | HTMLの原稿・断片、生成スクリプト、採用判断 |

## デザインと動きの参照

[Pier Gorelliのサイト](https://piergorelli.com/)を、余白、タイポグラフィ、細い線、ポインターとスクロールに対する反応の参考として観察しました。参照時のファイルは次の通りです。

| 参照ファイル | 観察した内容 |
| --- | --- |
| [`Base.C9zRrNzs.css`](https://piergorelli.com/_astro/Base.C9zRrNzs.css) | 基本の文字・余白・色・操作部 |
| [`index.BQvTdONs.css`](https://piergorelli.com/_astro/index.BQvTdONs.css) | ヒーロー、線、下層の構成 |
| [`hero-gl.Dqb3x-ht.js`](https://piergorelli.com/_astro/hero-gl.Dqb3x-ht.js) | 等高線の面とポインターへの反応 |
| [`motion.BayZm8lk.js`](https://piergorelli.com/_astro/motion.BayZm8lk.js) | 見出しの表示、文字の塗り、スクロールの間合い |
| [`work-stage.DNfSNIgW.js`](https://piergorelli.com/_astro/work-stage.DNfSNIgW.js) | 内容を切り替えたときの視覚的な反応 |

これらのCSS・JavaScriptバンドルは、このリポジトリに転載していません。FORM / TONEの構成と各操作は独自に実装しています。特に `terrain.js` は独自の地形関数とmarching squaresを使うCanvas 2Dの実装で、参照サイトのWebGLシェーダーをコピーしたものではありません。地形は装飾表現であり、実測データではありません。

細い線はポインター付近で静かに変化し、操作が収束すると描画を停止します。スマートフォン、動きを減らす設定、画面外では負荷を抑え、文字の内容と音の操作は保ちます。

## フォントと内容の出典

Geist / Geist Monoを使用しています。フォントの配布元は [Vercel Geist Fonts](https://github.com/vercel/geist-font)、ライセンスは **SIL Open Font License 1.1** です。ライセンス全文を `docs/assets/Geist-OFL.txt` に同梱しています。

内容の出発点は映像作品 [Sonic Geometry — The Language of Frequency and Form](https://www.youtube.com/watch?v=FY74AFQl2qQ)です。動画で語られる解釈と、数学・単位・音の比率として確かめられる関係を分け、サイト内に出典を記載しています。
