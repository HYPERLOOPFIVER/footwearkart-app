Add-Type -AssemblyName System.Drawing
$cropDir = Join-Path (Get-Location) 'tmp\pdfs\invoice-product-crops'
$csvPath = Join-Path (Get-Location) 'tmp\pdfs\first_invoice_products.csv'
$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg' | Select-Object -First 1
$encoderParams = [System.Drawing.Imaging.EncoderParameters]::new(1)
$encoderParams.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]70)

function ConvertTo-CompactDataUri([string]$sourceUri) {
  $encoded = $sourceUri.Substring($sourceUri.IndexOf(',') + 1)
  $bytes = [Convert]::FromBase64String($encoded)
  $stream = [System.IO.MemoryStream]::new($bytes)
  $source = [System.Drawing.Bitmap]::FromStream($stream)
  $canvas = [System.Drawing.Bitmap]::new(160, 160)
  $graphics = [System.Drawing.Graphics]::FromImage($canvas)
  $graphics.Clear([System.Drawing.Color]::White)
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $scale = [Math]::Min(146 / $source.Width, 146 / $source.Height)
  $w = [int][Math]::Round($source.Width * $scale); $h = [int][Math]::Round($source.Height * $scale)
  $graphics.DrawImage($source, [int][Math]::Floor((160 - $w) / 2), [int][Math]::Floor((160 - $h) / 2), $w, $h)
  $out = [System.IO.MemoryStream]::new()
  $canvas.Save($out, $jpegCodec, $encoderParams)
  $uri = 'data:image/jpeg;base64,' + [Convert]::ToBase64String($out.ToArray())
  $out.Dispose(); $graphics.Dispose(); $canvas.Dispose(); $source.Dispose(); $stream.Dispose()
  return $uri
}

$first = @{}
foreach ($row in (Import-Csv -LiteralPath $csvPath)) {
  $parts = $row.sku -split '-'
  if ($parts.Length -ge 2 -and $row.image.StartsWith('data:image/')) { $first["$($row.articleNumber)|$($parts[1])"] = ConvertTo-CompactDataUri $row.image }
}
$cropNames = @('sge21012-lgry','sge21055-wht','sge22006-bge','sge22006-dgry','sge22020-nblu','sge22020-wht','sge22024-olv','hgr10501-boys-rdbk','hgr10501-gents-blbk','hgr10501-gents-rdbk','hgr10509-blbk','hgr10509-rdbk','hgr10523-blbk','hgr10523-rdbk','wgp53410-olv-catalog','wlr72048-mros-catalog')
$crops = @{}
foreach ($name in $cropNames) {
  $path = Join-Path $cropDir ($name + '.jpg')
  $bytes = [System.IO.File]::ReadAllBytes($path)
  $crops[$name] = ConvertTo-CompactDataUri ('data:image/jpeg;base64,' + [Convert]::ToBase64String($bytes))
}
$fallbackPath = Join-Path (Get-Location) 'tmp\pdfs\GG5688-Brown.jpg'
$fallbackBytes = [System.IO.File]::ReadAllBytes($fallbackPath)
$first['GG5688|TAN'] = ConvertTo-CompactDataUri ('data:image/jpeg;base64,' + [Convert]::ToBase64String($fallbackBytes))
$first['WGP53410|OLV'] = $crops['wgp53410-olv-catalog']
$first['WLR72048|MROS'] = $crops['wlr72048-mros-catalog']
$payload = [ordered]@{ firstInvoice = $first; crops = $crops } | ConvertTo-Json -Depth 5 -Compress
$output = Join-Path (Get-Location) 'tmp\pdfs\compact_asset_payload.json'
[System.IO.File]::WriteAllText($output, $payload, [System.Text.UTF8Encoding]::new($false))
"Assets: $($first.Count) first invoice images + $($crops.Count) catalogue crops; JSON $($payload.Length) chars"
