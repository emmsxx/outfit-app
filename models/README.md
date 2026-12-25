# Background removal models

Both are U²-Net by Xuebin Qin and others (https://github.com/xuebinqin/U-2-Net), under the Apache License 2.0
(see `LICENSE`). They run on your device, so photos never leave it.

- `u2net-compressed.onnx` ("Best quality"): the official U²-Net model, compressed by Kikedao
  (https://github.com/xuebinqin/U-2-Net/issues/295) and shared by rembg as `silueta.onnx`.
- `u2net-small.onnx` ("Smaller"): U²-Net's own lightweight version, u2netp, converted to ONNX
  (https://huggingface.co/BritishWerewolf/U-2-Netp).

To swap a model, add the new file here under a new name and change its entry in `CUTOUT_MODELS` in `cutout.js`.
Check its licence first.
