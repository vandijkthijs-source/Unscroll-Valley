from PIL import Image
from pathlib import Path
folder=Path(__file__).parent
files=[folder/f'brug_{i:04d}.png' for i in range(235,427,2)]
frames=[Image.open(p).convert("RGBA") for p in files]
frames[0].save(folder/'Oversteek.webp', save_all=True,append_images=frames[1:],duration=[83,84,83]*32,loop=0,quality=88,method=4)
print(Image.open(folder/'Oversteek.webp').n_frames)
