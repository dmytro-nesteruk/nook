# Draws the Nook icon (build/icon.png, 512×512): a white “N” on a purple rounded square.
# electron-builder makes the Windows .ico from it on its own.
# Run: powershell -ExecutionPolicy Bypass -File build\make-icon.ps1
Add-Type -AssemblyName System.Drawing
$size = 512
$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.TextRenderingHint = 'AntiAliasGridFit'
$g.Clear([System.Drawing.Color]::Transparent)

# Rounded square with a small margin (like Windows 11 system icons).
$pad = 24; $r = 112; $w = $size - 2 * $pad
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc($pad, $pad, 2 * $r, 2 * $r, 180, 90)
$path.AddArc($pad + $w - 2 * $r, $pad, 2 * $r, 2 * $r, 270, 90)
$path.AddArc($pad + $w - 2 * $r, $pad + $w - 2 * $r, 2 * $r, 2 * $r, 0, 90)
$path.AddArc($pad, $pad + $w - 2 * $r, 2 * $r, 2 * $r, 90, 90)
$path.CloseFigure()
# Gradient from Nook's accent color (#7c5cff) to a darker shade.
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point $size, $size), ([System.Drawing.Color]::FromArgb(255, 0x9a, 0x80, 0xff)), ([System.Drawing.Color]::FromArgb(255, 0x5a, 0x3c, 0xe0))
$g.FillPath($brush, $path)

# The letter centered (by its actual bounds, not by the text line).
$font = New-Object System.Drawing.Font 'Segoe UI', 300, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$glyph = New-Object System.Drawing.Drawing2D.GraphicsPath
$glyph.AddString('N', $font.FontFamily, [int]$font.Style, $font.Size, (New-Object System.Drawing.Point 0, 0), [System.Drawing.StringFormat]::GenericTypographic)
$b = $glyph.GetBounds()
$m = New-Object System.Drawing.Drawing2D.Matrix
$m.Translate(($size - $b.Width) / 2 - $b.X, ($size - $b.Height) / 2 - $b.Y)
$glyph.Transform($m)
$g.FillPath([System.Drawing.Brushes]::White, $glyph)

$out = Join-Path $PSScriptRoot 'icon.png'
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"saved $out"
