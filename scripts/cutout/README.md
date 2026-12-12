# 立绘去背景工具（scripts/cutout）

把「双人搭档」水彩立绘从纸底上切出来，做成游戏可直接用的 **RGBA PNG**。

## 处理结果

| 输出 | 说明 |
| --- | --- |
| `assets/characters/duo-partners.png` | 主资源：两位角色 + 脚下土堆/青草 + **半透明烟雾**，纸底全透明 |
| `assets/characters/duo-partners-clean.png` | 同上但不含烟雾（引擎自己加特效时用这份） |

尺寸 1344 × 1698，8-bit RGBA，直通（非预乘）alpha，可直接贴到任意背景上。

## 流程

1. **isnet-anime**（rembg 的动漫抠图模型，ONNX，本地 CPU 推理）给出角色剪影；
   模型 1024² 输入，输出再放大到原图尺寸。
2. 剪影带内用 `C = αF + (1-α)B` 反解 α：F/B 由确定前景、确定背景的颜色场传播得到，
   边缘因此贴合笔触而不是模型网格，也不会留白边。
3. 轮廓内部强制不透明（水彩薄涂不是玻璃），细发丝保留柔和 alpha。
4. **地面**用「离纸色距离」当颜料覆盖率：土块实心、笔触间的纸缝保持透明，
   边缘颜色对纸色反预乘，放在深色 UI 上不会出现白圈。
5. **烟雾**按离纸色的浓度给 0–0.55 的 alpha，靠画布边缘处淡出，
   这样任何背景下都是“雾”而不是一块灰。
6. 裁到内容范围并留 14px 边距。

## 复现

```powershell
python scripts/cutout/fetch_model.py                  # 首次：下载 176MB 模型
python scripts/cutout/infer_mask.py .work/duo-original.jpg   # 生成角色 mask
python scripts/cutout/make_cutout.py `                # 生成成品
  --out assets/characters/duo-partners.png `
  --clean-out assets/characters/duo-partners-clean.png
python scripts/cutout/preview.py assets/characters/duo-partners.png   # 检查用预览
```

可选参数：`--no-smoke`、`--no-ground`、`--smoke-gain`、`--pad`、`--shadow`
（`--shadow` 会额外输出一张带柔和接触阴影的版本）。

依赖：`numpy` + `Pillow` + `onnxruntime`（当前运行环境已自带）。
`matte.py` 里是自实现的 guided filter / 颜色场传播，没有 cv2、scipy 依赖。
