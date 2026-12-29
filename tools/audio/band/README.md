# 背景音樂〈恭喜恭喜〉的編曲程式

用真實樂器取樣演奏，遊戲用的是 B（溫暖版）；A 是熱鬧版。要有 Python（mido、soundfile、scipy、pyloudnorm、pedalboard）、ffmpeg 和 sfizz 1.2.3。

程式裡是相對路徑，要先建一個工作資料夾，把這些檔案放在裡面的 `my/`，sfizz 解壓到 `sfizz/x/`，取樣放 `smp/`。

1. `get.py`：下載取樣。清單檔 `my/VCSL.files`、`my/VSCO.files` 是兩個 GitHub 倉庫的檔案路徑，一行一個；下載後要把 ogg 轉成同名 wav。
2. `sfz.py`：修正每個取樣的音準和音量，產生 `v2/sfz/`。
3. `arr.py B`、`arr.py B 1.2`：編曲並演奏各聲部。
4. `mix.py B`、`mix.py B 1.2`：混音。`v2/v2b_music_game80.mp3` 是 `song.mp3`，`v2/v2b_music_fast_game64.mp3` 是 `song_fast.mp3`。
5. `chk.py B`：檢查音準和撞音。
