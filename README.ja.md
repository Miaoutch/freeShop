# freeShop — Claude Code のコミュニティ mod

[English](README.md) | 日本語

**freeShop** は [Claude Code](https://claude.com/claude-code) 向けの、フリーでオープンな mod のコレクションです。テーマ、ペイン、スラッシュコマンド、ステータスライン、フック。誰でも 2 つのコマンドでインストールでき、誰でもプルリクエストで自分の mod を追加できます。

- **フリーでオープン。** すべての mod は MIT ライセンスで、ソースもこのリポジトリにあります。
- **各 mod が何をするか明確。** ほとんどの mod はサンドボックス化されています。インターネットを使う、プログラムを実行する、AI を呼び出す mod も歓迎ですが、それらには **Extended** のラベルが付き、その扱いを明記する必要があります。すべての mod は自動チェックに加え、マージ前にメンテナーが目を通します（[セキュリティポリシー](SECURITY.md)）。
- **コミュニティで作られている。** 初めての mod でも 10 分足らずで公開できます。[まずはここから](CONTRIBUTING.md)。

## 注目の mod: Side Panel

<a href="mods/side-panel"><img src="mods/side-panel/preview.png" alt="Claude・ChatGPT・Gemini の使用量リングとヘルパーエージェントごとのライブカードを表示する Side Panel" width="240" align="right"></a>

[**Side Panel**](mods/side-panel) は [cyril12E](https://github.com/cyril12E) による mod で、デスクトップアプリでチャットの横にペインを開いておけます。Claude の使用量リングと最初に達する上限、コンテキストの残量、これまでのチャットのコスト、そして作業中のヘルパーエージェントごとのライブカードを表示します。ChatGPT と Gemini の使用量リングはオプションです。

```
/plugin install side-panel@freeshop
```

`/side-panel` と入力して開きます。extended mod であり、オプション機能は有効にするまでオフのままです。何を行うかはすべて[権限のセクション](mods/side-panel/README.md#permissions)に記載されています。

<br clear="right">

## インストール

Claude Code のターミナルセッションで freeShop を一度追加すると、あとは名前でどの mod でもインストールできます。

```
/plugin marketplace add Miaoutch/freeShop
/plugin install side-panel@freeshop
/plugin install sidebar-organizer@freeshop
/plugin install secret-shield@freeshop
/plugin install always-language@freeshop
```

ソースの追加には `y` と答え、スコープを選びます（Enter を押すと "user" のままになり、mod はすべてのセッションで読み込まれます）。

シェルからは、`claude plugin marketplace add Miaoutch/freeShop` と `claude plugin install sidebar-organizer@freeshop` の 2 ステップで同じことができます。

Claude デスクトップアプリでは、プロンプトボックスの横の **+** をクリックし、**Plugins** → **Add marketplace** と進んで `Miaoutch/freeShop` と入力し、欲しい mod を追加します。

新しい mod やアップデートを後から取り込むには: `/plugin marketplace update freeshop`。

## ギャラリー

| mod | 概要 | 動作環境 | 権限 |
| --- | --- | --- | --- |
| [**side-panel**](mods/side-panel) `featured`<br><img src="mods/side-panel/preview.png" alt="Claude・ChatGPT・Gemini の使用量リングとヘルパーカードを表示する Side Panel" width="200"> | チャットの横に開くペイン: Claude の使用量リングと最初に達する上限、コンテキストの残量、チャットのコスト、作業中のヘルパーエージェントごとのライブカード。ChatGPT と Gemini のリングはオプション。`/side-panel` で開けます。作成者は [cyril12E](https://github.com/cyril12E)。 | デスクトップアプリ | Extended |
| [**sidebar-organizer**](mods/sidebar-organizer) `beta`<br><img src="mods/sidebar-organizer/preview.png" alt="セッションをフォルダーごとに整理して表示する Sidebar organizer ペイン" width="360"> | セッションをサイドバーのフォルダーに整理し、検索し、古いものを一括でアーカイブまたは削除できるペイン。`/organizer` で開けます。 | デスクトップアプリ | Sandboxed |
| [**secret-shield**](mods/secret-shield)<br><img src="mods/secret-shield/preview.png" alt="GitHub トークンを含む Write を拒否する Secret Shield" width="360"> | Claude が API キー、トークン、秘密鍵をファイルやシェルコマンドに書き込むのをブロックします。設定は不要です。 | ターミナルとデスクトップアプリ | Sandboxed |
| [**always-language**](mods/always-language)<br><img src="mods/always-language/preview.png" alt="Always Language: 英語の質問にフランス語で回答し、git コマンドはそのまま" width="360"> | 選んだ言語（デフォルトはフランス語）で Claude が常に答えるようになります。コード、識別子、コミットメッセージはそのままです。変更は `/lang <language>` で。 | ターミナルとデスクトップアプリ | Sandboxed |
| **あなたの mod をここに** | テーマ、ペイン、コマンド、サウンド、他の AI とやりとりするパネル… [10 分で追加できます](CONTRIBUTING.md)。 | | |

**Sandboxed** な mod は Claude Code 自身だけを変更します。**Extended** な mod はさらにインターネットを使ったり、プログラムを実行したり、AI を呼び出したりします。インストール前にその権限のセクションを読んでください。

## mod を追加する

1. このリポジトリをフォークします。
2. `template/my-mod` を `mods/<your-mod-name>` にコピーして、自分のものにします（Claude Code に "Claude Code の mod を作って" と頼めば、一緒に書き上げてくれます）。
3. `preview.png`（スクリーンショットか GIF）と短い README を追加します。
4. `.claude-plugin/marketplace.json` に登録し、プルリクエストを出します。

完全な手順、命名ルール、チェックリストは **[CONTRIBUTING.md](CONTRIBUTING.md)** にあります。アイデアをお探しですか？ [good first issue](https://github.com/Miaoutch/freeShop/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) を見てください。

## 仕組み

freeShop は普通の Claude Code プラグインソースです。`.claude-plugin/marketplace.json` がすべての mod を一覧し、各 mod は `mods/` の下の自分専用のフォルダーに、`.claude-plugin/plugin.json` マニフェストとコードとともに置かれています。Claude Code は freeShop を追加したときにこのファイルを読み、リクエストに応じてフォルダーから mod をインストールします。

```
freeShop/
├── .claude-plugin/marketplace.json   the list of mods
├── mods/
│   └── sidebar-organizer/            one folder per mod
│       ├── .claude-plugin/plugin.json
│       ├── hooks/                    the mod's code
│       ├── preview.png
│       └── README.md
├── template/my-mod/                  copy this to start a mod
└── scripts/validate.mjs              the checks CI runs on every pull request
```

## 安全性

mod はあなたの Claude Code セッションの中でコードを実行します。freeShop の mod がインターネットを使い、プログラムを実行し、AI を呼び出せるのは、それを宣言している場合だけです。すべてのホストは `plugin.json` に列挙され、README には何を送り、実行し、呼び出すかが書かれています。隠れた機能、難読化されたコード、バイナリ、黙って課金が発生する仕組みは一切受け入れません。完全なルールと問題の非公開の報告先については、[セキュリティポリシー](SECURITY.md)を読んでください。

## ライセンス

[MIT](LICENSE)。各 mod は、その作者によって同じライセンスで公開されています。

freeShop はコミュニティプロジェクトであり、Anthropic と提携しておらず、承認も受けていません。
