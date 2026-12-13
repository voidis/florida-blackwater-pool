param(
  [Parameter(Mandatory = $true)][string]$Out,
  [Parameter(Mandatory = $true)][string]$In
)
Add-Type -AssemblyName System.Drawing
$files = $In -split ','
$imgs = @()
foreach ($p in $files) { $imgs += [System.Drawing.Image]::FromFile($p) }
$w = $imgs[0].Width
$h = $imgs[0].Height
$bmp = New-Object System.Drawing.Bitmap ($w * $imgs.Count), $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
for ($i = 0; $i -lt $imgs.Count; $i++) {
  $g.DrawImage($imgs[$i], $i * $w, 0, $w, $h)
}
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
foreach ($im in $imgs) { $im.Dispose() }
Write-Output "$Out strip $($w * $imgs.Count)x$h"
