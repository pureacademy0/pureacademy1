param()

$ErrorActionPreference = "Stop"
$rootPath = [System.IO.Path]::GetFullPath($PSScriptRoot)
$dataPath = if ($env:DATA_PATH) { [System.IO.Path]::GetFullPath($env:DATA_PATH) } else { Join-Path $rootPath "data" }
$usersPath = Join-Path $dataPath "users.json"
$courseVideosPath = Join-Path $dataPath "course-videos.json"
$sessionsPath = Join-Path $dataPath "sessions.json"
$videoStoragePath = Join-Path $dataPath "Videos"
$adminSecretPath = Join-Path $rootPath ".admin-password"
$listenPrefix = if ($env:LISTEN_PREFIX) { $env:LISTEN_PREFIX } elseif ($env:PORT) { "http://+:$($env:PORT)/" } else { "http://127.0.0.1:8080/" }
$adminUsername = if ($env:ADMIN_USERNAME) { $env:ADMIN_USERNAME } else { "Ahasan" }
$adminPassword = $env:ADMIN_PASSWORD
$cookieSecure = $env:COOKIE_SECURE -eq "true"

if ([string]::IsNullOrWhiteSpace($adminPassword) -and (Test-Path -LiteralPath $adminSecretPath)) {
    try {
        $securePassword = Get-Content -LiteralPath $adminSecretPath -Raw | ConvertTo-SecureString
        $adminPassword = [Net.NetworkCredential]::new("", $securePassword).Password
    } catch {
        throw "Cannot decrypt .admin-password for this Windows account. Set ADMIN_PASSWORD for this server process."
    }
}

if ([string]::IsNullOrWhiteSpace($adminPassword)) {
    throw "Set ADMIN_PASSWORD or create the encrypted .admin-password file. See SERVER_SETUP.md."
}

New-Item -ItemType Directory -Path $dataPath -Force | Out-Null
if (-not (Test-Path -LiteralPath $usersPath)) {
    [System.IO.File]::WriteAllText($usersPath, "[]", [System.Text.Encoding]::UTF8)
}
if (-not (Test-Path -LiteralPath $courseVideosPath)) {
    $defaultCourseVideosPath = Join-Path $rootPath "default-data/course-videos.json"
    if (-not (Test-Path -LiteralPath $defaultCourseVideosPath)) {
        $defaultCourseVideosPath = Join-Path $rootPath "data/course-videos.json"
    }
    if ($courseVideosPath -ne $defaultCourseVideosPath -and (Test-Path -LiteralPath $defaultCourseVideosPath)) {
        Copy-Item -LiteralPath $defaultCourseVideosPath -Destination $courseVideosPath
    } else {
        [System.IO.File]::WriteAllText($courseVideosPath, "{}", [System.Text.Encoding]::UTF8)
    }
}
if (-not (Test-Path -LiteralPath $sessionsPath)) {
    [System.IO.File]::WriteAllText($sessionsPath, "{}", [System.Text.Encoding]::UTF8)
}

$script:users = @((Get-Content -LiteralPath $usersPath -Raw -Encoding UTF8 | ConvertFrom-Json))
$script:courseVideos = Get-Content -LiteralPath $courseVideosPath -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $script:courseVideos) { $script:courseVideos = [PSCustomObject]@{} }
$script:sessions = @{}
$savedSessions = Get-Content -LiteralPath $sessionsPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ($savedSessions) {
    foreach ($savedSession in $savedSessions.PSObject.Properties) {
        $record = $savedSession.Value
        if ($savedSession.Name -notmatch "^[a-f0-9]{64}$" -or $record.role -notin @("user", "admin")) { continue }
        if ($record.role -eq "admin" -and $record.expiresAt) {
            try {
                if ([DateTime]::Parse($record.expiresAt).ToUniversalTime() -le [DateTime]::UtcNow) { continue }
            } catch {
                continue
            }
        }
        $script:sessions[$savedSession.Name] = @{
            role = [string]$record.role
            userId = [string]$record.userId
            expiresAt = if ($record.expiresAt) { [string]$record.expiresAt } else { $null }
        }
    }
}
$script:loginAttempts = @{}
$script:iterations = 210000
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($listenPrefix)

function Save-Users {
    $json = ConvertTo-Json -InputObject @($script:users) -Depth 8
    $temporaryPath = "$usersPath.tmp"
    [System.IO.File]::WriteAllText($temporaryPath, $json, (New-Object System.Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temporaryPath -Destination $usersPath -Force
}

function Save-CourseVideos {
    $json = ConvertTo-Json -InputObject $script:courseVideos -Depth 6
    $temporaryPath = "$courseVideosPath.tmp"
    [System.IO.File]::WriteAllText($temporaryPath, $json, (New-Object System.Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temporaryPath -Destination $courseVideosPath -Force
}

function Save-Sessions {
    $json = ConvertTo-Json -InputObject $script:sessions -Depth 5 -Compress
    $temporaryPath = "$sessionsPath.tmp"
    [System.IO.File]::WriteAllText($temporaryPath, $json, (New-Object System.Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temporaryPath -Destination $sessionsPath -Force
}

function Send-Json($response, [int]$statusCode, $value) {
    $response.StatusCode = $statusCode
    $response.ContentType = "application/json; charset=utf-8"
    $bytes = [System.Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $value -Depth 8 -Compress))
    $response.ContentLength64 = $bytes.Length
    $response.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Send-Empty($response, [int]$statusCode) {
    $response.StatusCode = $statusCode
    $response.ContentLength64 = 0
}

function Read-Json($request) {
    if ($request.ContentLength64 -gt 4MB) {
        throw "Request is too large."
    }
    $reader = New-Object System.IO.StreamReader($request.InputStream, $request.ContentEncoding)
    try {
        $text = $reader.ReadToEnd()
    } finally {
        $reader.Dispose()
    }
    if ([string]::IsNullOrWhiteSpace($text)) {
        throw "Request body is required."
    }
    return ($text | ConvertFrom-Json)
}

function New-PasswordRecord([string]$password) {
    $salt = New-Object byte[] 16
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $random.GetBytes($salt)
    } finally {
        $random.Dispose()
    }
    $derive = [System.Security.Cryptography.Rfc2898DeriveBytes]::new(
        $password, $salt, $script:iterations, [System.Security.Cryptography.HashAlgorithmName]::SHA256
    )
    try {
        return @{
            salt = [Convert]::ToBase64String($salt)
            hash = [Convert]::ToBase64String($derive.GetBytes(32))
        }
    } finally {
        $derive.Dispose()
    }
}

function Test-Password([string]$password, [string]$saltText, [string]$hashText) {
    $salt = [Convert]::FromBase64String($saltText)
    $expected = [Convert]::FromBase64String($hashText)
    $derive = [System.Security.Cryptography.Rfc2898DeriveBytes]::new(
        $password, $salt, $script:iterations, [System.Security.Cryptography.HashAlgorithmName]::SHA256
    )
    try {
        $actual = $derive.GetBytes($expected.Length)
        $difference = 0
        for ($index = 0; $index -lt $expected.Length; $index++) {
            $difference = $difference -bor ($expected[$index] -bxor $actual[$index])
        }
        return $difference -eq 0
    } finally {
        $derive.Dispose()
    }
}

function Test-Secret([string]$provided, [string]$expected) {
    $providedBytes = [System.Text.Encoding]::UTF8.GetBytes($provided)
    $expectedBytes = [System.Text.Encoding]::UTF8.GetBytes($expected)
    $difference = $providedBytes.Length -bxor $expectedBytes.Length
    $limit = [Math]::Max($providedBytes.Length, $expectedBytes.Length)
    for ($index = 0; $index -lt $limit; $index++) {
        $left = if ($index -lt $providedBytes.Length) { $providedBytes[$index] } else { 0 }
        $right = if ($index -lt $expectedBytes.Length) { $expectedBytes[$index] } else { 0 }
        $difference = $difference -bor ($left -bxor $right)
    }
    return $difference -eq 0
}

function New-Session([string]$role, [string]$userId, $request, $response) {
    $randomBytes = New-Object byte[] 32
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $random.GetBytes($randomBytes)
    } finally {
        $random.Dispose()
    }
    $token = [Convert]::ToBase64String($randomBytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
    $hasExpiry = $role -eq "admin"
    $expiresAt = if ($hasExpiry) { [DateTime]::UtcNow.AddHours(8).ToString("o") } else { $null }
    $tokenBytes = [System.Text.Encoding]::UTF8.GetBytes($token)
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    try {
        $sessionKey = ([BitConverter]::ToString($sha256.ComputeHash($tokenBytes))).Replace("-", "").ToLowerInvariant()
    } finally {
        $sha256.Dispose()
    }
    $script:sessions[$sessionKey] = @{
        role = $role
        userId = $userId
        expiresAt = $expiresAt
    }
    Save-Sessions
    $securePart = if ($script:cookieSecure -or $request.IsSecureConnection) { "; Secure" } else { "" }
    $maxAge = if ($hasExpiry) { 28800 } else { 2147483647 }
    $response.Headers.Add("Set-Cookie", "PA_SESSION=$token; Path=/; Max-Age=$maxAge; HttpOnly; SameSite=Strict$securePart")
}

function Get-Session($request) {
    $cookie = $request.Cookies["PA_SESSION"]
    if (-not $cookie) { return $null }
    $tokenBytes = [System.Text.Encoding]::UTF8.GetBytes($cookie.Value)
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    try {
        $sessionKey = ([BitConverter]::ToString($sha256.ComputeHash($tokenBytes))).Replace("-", "").ToLowerInvariant()
    } finally {
        $sha256.Dispose()
    }
    if (-not $script:sessions.ContainsKey($sessionKey)) { return $null }
    $session = $script:sessions[$sessionKey]
    if ($session.expiresAt) {
        if ([DateTime]::Parse($session.expiresAt).ToUniversalTime() -le [DateTime]::UtcNow) {
            $null = $script:sessions.Remove($sessionKey)
            Save-Sessions
            return $null
        }
    }
    return $session
}

function Clear-Session($request, $response) {
    $cookie = $request.Cookies["PA_SESSION"]
    if ($cookie) {
        $tokenBytes = [System.Text.Encoding]::UTF8.GetBytes($cookie.Value)
        $sha256 = [System.Security.Cryptography.SHA256]::Create()
        try {
            $sessionKey = ([BitConverter]::ToString($sha256.ComputeHash($tokenBytes))).Replace("-", "").ToLowerInvariant()
        } finally {
            $sha256.Dispose()
        }
        if ($script:sessions.ContainsKey($sessionKey)) {
            $null = $script:sessions.Remove($sessionKey)
            Save-Sessions
        }
    }
    $securePart = if ($script:cookieSecure -or $request.IsSecureConnection) { "; Secure" } else { "" }
    $response.Headers.Add("Set-Cookie", "PA_SESSION=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict$securePart")
}

function Get-PublicUser($user) {
    return @{
        id = $user.id
        name = $user.name
        phone = $user.phone
        email = $user.email
        fatherName = $user.fatherName
        fatherPhone = $user.fatherPhone
        guardianName = $user.guardianName
        guardianPhone = $user.guardianPhone
        address = $user.address
        employeeId = $user.employeeId
        nidNumber = $user.nidNumber
        profileImage = $user.profileImage
        createdAt = $user.createdAt
        lastLoginAt = $user.lastLoginAt
        lastSeenAt = $user.lastSeenAt
        isActive = $user.isActive
    }
}

function Get-UserById([string]$id) {
    foreach ($user in $script:users) {
        if ($user.id -eq $id) { return $user }
    }
    return $null
}

function Get-CourseDetails([string]$courseId) {
    $courses = @{
        "digital-marketing" = @{ title = "AI Powered Digital Marketing Mastery"; amount = "BDT 23,000" }
        "digital-marketing-spoken" = @{ title = "AI Powered Digital Marketing Mastery with Spoken English Combo"; amount = "BDT 29,000" }
        "graphic-design" = @{ title = "All in One Graphic Design"; amount = "BDT 28,500" }
        "web-development" = @{ title = "Web Design & Development"; amount = "BDT 24,000" }
        "ai-n8n" = @{ title = "AI Automation Engineering with n8n"; amount = "BDT 23,500" }
    }
    if ($courses.ContainsKey($courseId)) { return $courses[$courseId] }
    return $null
}

function Get-UserEnrollments($user) {
    if (-not ($user.PSObject.Properties.Name -contains "enrollments")) {
        $user | Add-Member -NotePropertyName enrollments -NotePropertyValue @()
    }
    if ($null -eq $user.enrollments) { return @() }
    return @($user.enrollments)
}

function Get-ProtectedCourseId([string]$urlPath) {
    $fileName = [System.IO.Path]::GetFileName($urlPath)
    if ($urlPath -match "^/Videos/(ai-n8n|digital-marketing-spoken|digital-marketing|graphic-design|web-development)/") {
        return $Matches[1]
    }
    if ($urlPath.StartsWith("/HTML/Course-Lessons/", [System.StringComparison]::OrdinalIgnoreCase)) {
        if ($fileName -match "^(ai-n8n|digital-marketing-spoken|digital-marketing|graphic-design|web-development)-lesson-\d{2}\.html$") {
            return $Matches[1]
        }
    }
    if ($fileName -match "^class-(ai-n8n|digital-marketing-spoken|digital-marketing|graphic-design|web-development)\.html$") {
        return $Matches[1]
    }
    return $null
}

function Test-LoginThrottle([string]$ip) {
    if (-not $script:loginAttempts.ContainsKey($ip)) { return $false }
    $entry = $script:loginAttempts[$ip]
    if ($entry.lockedUntil -and $entry.lockedUntil -gt [DateTime]::UtcNow) { return $true }
    if ($entry.lockedUntil) { $script:loginAttempts.Remove($ip) }
    return $false
}

function Record-FailedLogin([string]$ip) {
    if (-not $script:loginAttempts.ContainsKey($ip)) {
        $script:loginAttempts[$ip] = @{ count = 0; lockedUntil = $null }
    }
    $entry = $script:loginAttempts[$ip]
    $entry.count++
    if ($entry.count -ge 5) {
        $entry.lockedUntil = [DateTime]::UtcNow.AddMinutes(15)
    }
}

function Get-OnlineStatus($user) {
    if (-not $user.isActive -or -not $user.lastSeenAt) { return $false }
    try {
        return ([DateTime]::Parse($user.lastSeenAt).ToUniversalTime() -gt [DateTime]::UtcNow.AddSeconds(-75))
    } catch {
        return $false
    }
}

function Handle-Api($request, $response) {
    $path = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath)
    $method = $request.HttpMethod
    $ip = $request.RemoteEndPoint.Address.ToString()

    if ($method -eq "POST" -and $path -eq "/api/auth/register") {
        $body = Read-Json $request
        $password = [string]$body.password
        $name = ([string]$body.name).Trim()
        $phone = ([string]$body.phone).Trim()
        $email = ([string]$body.email).Trim()
        $registrationLimits = @{ name = 120; phone = 32; email = 254; fatherName = 120; fatherPhone = 32; guardianName = 120; guardianPhone = 32; address = 1000; employeeId = 80; nidNumber = 80 }
        foreach ($field in $registrationLimits.Keys) {
            if (([string]$body.$field).Length -gt $registrationLimits[$field]) {
                Send-Json $response 400 @{ error = "এক বা একাধিক তথ্যের দৈর্ঘ্য বেশি।" }; return
            }
        }
        if ([string]::IsNullOrWhiteSpace($name) -or $phone.Length -lt 6 -or $phone.Length -gt 32 -or
            $email.Length -gt 254 -or $email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') {
            Send-Json $response 400 @{ error = "সঠিক নাম, মোবাইল নম্বর ও ইমেইল দিন।" }; return
        }
        if ($password.Length -lt 8 -or $password.Length -gt 256) {
            Send-Json $response 400 @{ error = "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।" }; return
        }
        foreach ($existing in $script:users) {
            if ($existing.phone -eq $phone -or $existing.email -eq $email) {
                Send-Json $response 409 @{ error = "এই মোবাইল নম্বর বা ইমেইল দিয়ে অ্যাকাউন্ট আছে।" }; return
            }
        }
        $passwordRecord = New-PasswordRecord $password
        $now = [DateTime]::UtcNow.ToString("o")
        $user = [PSCustomObject]@{
            id = [Guid]::NewGuid().ToString("N")
            name = $name
            phone = $phone
            email = $email
            fatherName = ([string]$body.fatherName).Trim()
            fatherPhone = ([string]$body.fatherPhone).Trim()
            guardianName = ([string]$body.guardianName).Trim()
            guardianPhone = ([string]$body.guardianPhone).Trim()
            address = ([string]$body.address).Trim()
            employeeId = ([string]$body.employeeId).Trim()
            nidNumber = ([string]$body.nidNumber).Trim()
            profileImage = ""
            passwordSalt = $passwordRecord.salt
            passwordHash = $passwordRecord.hash
            createdAt = $now
            lastLoginAt = $now
            lastSeenAt = $now
            isActive = $true
        }
        $script:users = @($script:users) + @($user)
        Save-Users
        New-Session "user" $user.id $request $response
        Send-Json $response 201 @{ user = (Get-PublicUser $user) }; return
    }

    if ($method -eq "POST" -and $path -eq "/api/auth/login") {
        if (Test-LoginThrottle $ip) { Send-Json $response 429 @{ error = "অনেকবার চেষ্টা হয়েছে। ১৫ মিনিট পরে চেষ্টা করুন।" }; return }
        $body = Read-Json $request
        $phone = ([string]$body.phone).Trim()
        $password = [string]$body.password
        $user = $null
        foreach ($candidate in $script:users) {
            if ($candidate.phone -eq $phone) { $user = $candidate; break }
        }
        if (-not $user -or -not (Test-Password $password $user.passwordSalt $user.passwordHash)) {
            Record-FailedLogin $ip
            Send-Json $response 401 @{ error = "মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়।" }; return
        }
        if (-not $user.isActive) { Send-Json $response 403 @{ error = "এই অ্যাকাউন্টটি বর্তমানে স্থগিত।" }; return }
        $null = $script:loginAttempts.Remove($ip)
        $user.lastLoginAt = [DateTime]::UtcNow.ToString("o")
        $user.lastSeenAt = $user.lastLoginAt
        Save-Users
        New-Session "user" $user.id $request $response
        Send-Json $response 200 @{ user = (Get-PublicUser $user) }; return
    }

    if ($method -eq "POST" -and $path -eq "/api/admin/login") {
        if (Test-LoginThrottle $ip) { Send-Json $response 429 @{ error = "অনেকবার চেষ্টা হয়েছে। ১৫ মিনিট পরে চেষ্টা করুন।" }; return }
        $body = Read-Json $request
        if (-not (Test-Secret ([string]$body.username) $adminUsername) -or
            -not (Test-Secret ([string]$body.password) $adminPassword)) {
            Record-FailedLogin $ip
            Send-Json $response 401 @{ error = "ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।" }; return
        }
        $null = $script:loginAttempts.Remove($ip)
        New-Session "admin" "" $request $response
        Send-Json $response 200 @{ username = $adminUsername }; return
    }

    if ($method -eq "POST" -and $path -eq "/api/auth/logout") {
        Clear-Session $request $response
        Send-Empty $response 204; return
    }

    $session = Get-Session $request
    if ($path -eq "/api/me") {
        if ($method -ne "GET" -or -not $session -or $session.role -ne "user") {
            Send-Json $response 401 @{ error = "লগইন প্রয়োজন।" }; return
        }
        $user = Get-UserById $session.userId
        if (-not $user -or -not $user.isActive) {
            Clear-Session $request $response
            Send-Json $response 401 @{ error = "এই অ্যাকাউন্টটি আর সক্রিয় নেই।" }; return
        }
        $user.lastSeenAt = [DateTime]::UtcNow.ToString("o")
        Save-Users
        Send-Json $response 200 @{ user = (Get-PublicUser $user) }; return
    }

    if ($path -eq "/api/me/enrollments" -and $method -eq "GET") {
        if (-not $session -or $session.role -ne "user") {
            Send-Json $response 401 @{ error = "লগইন প্রয়োজন।" }; return
        }
        $user = Get-UserById $session.userId
        if (-not $user -or -not $user.isActive) { Send-Json $response 401 @{ error = "এই অ্যাকাউন্টটি আর সক্রিয় নেই।" }; return }
        Send-Json $response 200 @{ enrollments = @(Get-UserEnrollments $user) }; return
    }

    if ($path -eq "/api/me/enrollments" -and $method -eq "POST") {
        if (-not $session -or $session.role -ne "user") { Send-Json $response 401 @{ error = "লগইন প্রয়োজন।" }; return }
        $user = Get-UserById $session.userId
        if (-not $user -or -not $user.isActive) { Send-Json $response 401 @{ error = "এই অ্যাকাউন্টটি আর সক্রিয় নেই।" }; return }
        $body = Read-Json $request
        $courseId = ([string]$body.courseId).Trim()
        $course = Get-CourseDetails $courseId
        $transactionId = ([string]$body.transactionId).Trim().ToUpperInvariant()
        $paymentMethod = ([string]$body.paymentMethod).Trim()
        if (-not $course) { Send-Json $response 400 @{ error = "সঠিক course নির্বাচন করুন।" }; return }
        if ($transactionId -notmatch "^[A-Z0-9]{6,32}$") {
            Send-Json $response 400 @{ error = "সঠিক Transaction ID দিন (৬-৩২টি অক্ষর)।" }; return
        }
        if ($paymentMethod -notin @("bKash", "Nagad", "Rocket", "Bangla QR")) {
            Send-Json $response 400 @{ error = "সঠিক payment method নির্বাচন করুন।" }; return
        }
        foreach ($candidate in $script:users) {
            foreach ($existing in @(Get-UserEnrollments $candidate)) {
                if ([string]$existing.transactionId -ieq $transactionId) {
                    Send-Json $response 409 @{ error = "এই Transaction ID আগে জমা দেওয়া হয়েছে।" }; return
                }
            }
        }
        $enrollments = @(Get-UserEnrollments $user)
        if (@($enrollments | Where-Object { $_.courseId -eq $courseId -and $_.status -in @("pending", "approved") }).Count -gt 0) {
            Send-Json $response 409 @{ error = "এই course-এর payment ইতিমধ্যে জমা দেওয়া হয়েছে।" }; return
        }
        $enrollment = [PSCustomObject]@{
            courseId = $courseId
            courseTitle = $course.title
            amount = $course.amount
            paymentMethod = $paymentMethod
            transactionId = $transactionId
            status = "pending"
            submittedAt = [DateTime]::UtcNow.ToString("o")
            approvedAt = $null
            cancelledAt = $null
        }
        $user.enrollments = @($enrollments) + @($enrollment)
        Save-Users
        Send-Json $response 201 @{ enrollment = $enrollment }; return
    }

    if ($path -eq "/api/me/profile" -and $method -eq "PATCH") {
        if (-not $session -or $session.role -ne "user") { Send-Json $response 401 @{ error = "লগইন প্রয়োজন।" }; return }
        $user = Get-UserById $session.userId
        if (-not $user -or -not $user.isActive) { Send-Json $response 401 @{ error = "এই অ্যাকাউন্টটি আর সক্রিয় নেই।" }; return }
        $body = Read-Json $request
        $profileFields = @("name", "phone", "email", "fatherName", "fatherPhone", "guardianName", "guardianPhone", "address", "employeeId", "nidNumber", "profileImage")
        $hasCurrentPassword = $body.PSObject.Properties.Name -contains "currentPassword"
        $hasProfileDetails = @($body.PSObject.Properties.Name | Where-Object { $_ -in $profileFields -and $_ -ne "profileImage" }).Count -gt 0
        if ($hasCurrentPassword -and -not (Test-Password ([string]$body.currentPassword) $user.passwordSalt $user.passwordHash)) {
            Send-Json $response 403 @{ error = "লগইন পাসওয়ার্ড সঠিক নয়।" }; return
        }
        if (-not $hasCurrentPassword -and $hasProfileDetails) {
            Send-Json $response 403 @{ error = "লগইন পাসওয়ার্ড সঠিক নয়।" }; return
        }
        $profileLimits = @{ name = 120; phone = 32; email = 254; fatherName = 120; fatherPhone = 32; guardianName = 120; guardianPhone = 32; address = 1000; employeeId = 80; nidNumber = 80 }
        foreach ($field in $profileFields) {
            if ($body.PSObject.Properties.Name -contains $field) {
                $value = [string]$body.$field
                if ($field -eq "profileImage" -and $value.Length -gt 3MB) {
                    Send-Json $response 413 @{ error = "ছবির আকার ২ MB-এর নিচে দিন।" }; return
                }
                if ($profileLimits.ContainsKey($field) -and $value.Length -gt $profileLimits[$field]) {
                    Send-Json $response 400 @{ error = "এক বা একাধিক তথ্যের দৈর্ঘ্য বেশি।" }; return
                }
                $user.$field = $value.Trim()
            }
        }
        if ([string]::IsNullOrWhiteSpace($user.name) -or [string]::IsNullOrWhiteSpace($user.phone) -or [string]::IsNullOrWhiteSpace($user.email)) {
            Send-Json $response 400 @{ error = "নাম, মোবাইল ও ইমেইল খালি রাখা যাবে না।" }; return
        }
        if ($user.phone.Length -lt 6 -or $user.phone.Length -gt 32 -or $user.email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') {
            Send-Json $response 400 @{ error = "সঠিক মোবাইল নম্বর ও ইমেইল দিন।" }; return
        }
        foreach ($other in $script:users) {
            if ($other.id -ne $user.id -and ($other.phone -eq $user.phone -or $other.email -eq $user.email)) {
                Send-Json $response 409 @{ error = "এই মোবাইল নম্বর বা ইমেইল অন্য অ্যাকাউন্টে ব্যবহৃত।" }; return
            }
        }
        Save-Users
        Send-Json $response 200 @{ user = (Get-PublicUser $user) }; return
    }

    if ($path -eq "/api/me/password" -and $method -eq "POST") {
        if (-not $session -or $session.role -ne "user") { Send-Json $response 401 @{ error = "লগইন প্রয়োজন।" }; return }
        $user = Get-UserById $session.userId
        if (-not $user -or -not $user.isActive) { Send-Json $response 401 @{ error = "এই অ্যাকাউন্টটি আর সক্রিয় নেই।" }; return }
        $body = Read-Json $request
        if (-not (Test-Password ([string]$body.currentPassword) $user.passwordSalt $user.passwordHash)) {
            Send-Json $response 403 @{ error = "বর্তমান পাসওয়ার্ড সঠিক নয়।" }; return
        }
        $newPassword = [string]$body.newPassword
        if ($newPassword.Length -lt 8 -or $newPassword.Length -gt 256) {
            Send-Json $response 400 @{ error = "নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।" }; return
        }
        $newRecord = New-PasswordRecord $newPassword
        $user.passwordSalt = $newRecord.salt
        $user.passwordHash = $newRecord.hash
        Save-Users
        Send-Json $response 200 @{ ok = $true }; return
    }

    if ($path -match "^/api/me/course-videos/([a-z0-9-]+)$" -and $method -eq "GET") {
        if (-not $session -or $session.role -ne "user") { Send-Json $response 401 @{ error = "লগইন প্রয়োজন।" }; return }
        $user = Get-UserById $session.userId
        if (-not $user -or -not $user.isActive) { Send-Json $response 401 @{ error = "এই অ্যাকাউন্টটি আর সক্রিয় নেই।" }; return }
        $courseId = $Matches[1]
        $approved = $false
        foreach ($enrollment in @(Get-UserEnrollments $user)) {
            if ($enrollment.courseId -eq $courseId -and $enrollment.status -eq "approved") { $approved = $true; break }
        }
        if (-not $approved) { Send-Json $response 403 @{ error = "এই course-এর payment এখনও approved নয়।" }; return }
        $courseVideoProperty = $script:courseVideos.PSObject.Properties[$courseId]
        $lessons = if ($courseVideoProperty) { @($courseVideoProperty.Value) } else { @() }
        Send-Json $response 200 @{ courseId = $courseId; lessons = $lessons }; return
    }

    if ($path -eq "/api/admin/course-videos" -and $method -eq "GET") {
        if (-not $session -or $session.role -ne "admin") { Send-Json $response 401 @{ error = "অ্যাডমিন লগইন প্রয়োজন।" }; return }
        $result = @{ "digital-marketing" = @(); "digital-marketing-spoken" = @(); "graphic-design" = @(); "web-development" = @(); "ai-n8n" = @() }
        foreach ($courseId in @("digital-marketing", "digital-marketing-spoken", "graphic-design", "web-development", "ai-n8n")) {
            $property = $script:courseVideos.PSObject.Properties[$courseId]
            if ($property) { $result[$courseId] = @($property.Value) }
        }
        Send-Json $response 200 @{ courseVideos = $result }; return
    }

    if ($path -eq "/api/admin/course-videos" -and $method -eq "PUT") {
        if (-not $session -or $session.role -ne "admin") { Send-Json $response 401 @{ error = "অ্যাডমিন লগইন প্রয়োজন。" }; return }
        $body = Read-Json $request
        $courseId = ([string]$body.courseId).Trim()
        $course = Get-CourseDetails $courseId
        if (-not $course) { Send-Json $response 400 @{ error = "সঠিক course নির্বাচন করুন।" }; return }
        $lessonRows = @($body.lessons)
        if ($lessonRows.Count -gt 20) { Send-Json $response 400 @{ error = "প্রতি course-এ সর্বোচ্চ ২০টি lesson রাখা যাবে।" }; return }
        $normalized = @()
        foreach ($lesson in $lessonRows) {
            $number = [int]$lesson.number
            $title = ([string]$lesson.title).Trim()
            $url = ([string]$lesson.url).Trim()
            if ($number -lt 1 -or $number -gt 20) { Send-Json $response 400 @{ error = "Lesson number ১-২০-এর মধ্যে হতে হবে।" }; return }
            if ($title.Length -gt 180) { Send-Json $response 400 @{ error = "Lesson title খুব বড়।" }; return }
            if ($url.Length -gt 4000) { Send-Json $response 400 @{ error = "Video URL খুব বড়।" }; return }
            if ($url -and $url -notmatch "^https?://" -and $url -notmatch "^/Videos/[a-z0-9-]+/lesson-[0-9]{2}\.(mp4|webm|ogv|mov)$") {
                Send-Json $response 400 @{ error = "সঠিক Video URL বা uploaded video path দিন।" }; return
            }
            $normalized += [PSCustomObject]@{ number = $number; title = $title; url = $url }
        }
        $property = $script:courseVideos.PSObject.Properties[$courseId]
        if ($property) {
            $script:courseVideos.$courseId = $normalized
        } else {
            $script:courseVideos | Add-Member -NotePropertyName $courseId -NotePropertyValue $normalized
        }
        Save-CourseVideos
        Send-Json $response 200 @{ courseId = $courseId; lessons = $normalized }; return
    }

    if ($path -match "^/api/admin/course-videos/([a-z0-9-]+)/([0-9]{1,2})/upload$" -and $method -eq "PUT") {
        if (-not $session -or $session.role -ne "admin") { Send-Json $response 401 @{ error = "অ্যাডমিন লগইন প্রয়োজন।" }; return }
        $courseId = $Matches[1]
        $lessonNumber = [int]$Matches[2]
        if (-not (Get-CourseDetails $courseId)) { Send-Json $response 400 @{ error = "সঠিক course নির্বাচন করুন।" }; return }
        if ($lessonNumber -lt 1 -or $lessonNumber -gt 20) { Send-Json $response 400 @{ error = "Lesson number ১-২০-এর মধ্যে হতে হবে।" }; return }
        if ($request.ContentLength64 -le 0) { Send-Json $response 400 @{ error = "Video file নির্বাচন করুন।" }; return }
        if ($request.ContentLength64 -gt 500MB) { Send-Json $response 413 @{ error = "Video file সর্বোচ্চ 500 MB হতে পারে।" }; return }

        $extension = ([string]$request.QueryString["filename"] | Split-Path -Leaf)
        $extension = [System.IO.Path]::GetExtension($extension).ToLowerInvariant()
        if ($extension -notin @(".mp4", ".webm", ".ogv", ".mov")) {
            Send-Json $response 400 @{ error = "MP4, WebM, OGV অথবা MOV video দিন।" }; return
        }
        $videoDirectory = Join-Path $videoStoragePath $courseId
        New-Item -ItemType Directory -Path $videoDirectory -Force | Out-Null
        $fileName = "lesson-{0:D2}{1}" -f $lessonNumber, $extension
        $videoPath = Join-Path $videoDirectory $fileName
        $stream = $request.InputStream
        $fileStream = [System.IO.File]::Open($videoPath, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
        try {
            $stream.CopyTo($fileStream)
        } finally {
            $fileStream.Dispose()
            $stream.Dispose()
        }

        $videoUrl = "/Videos/$courseId/$fileName"
        $property = $script:courseVideos.PSObject.Properties[$courseId]
        $lessons = if ($property) { @($property.Value) } else { @() }
        $lesson = @($lessons | Where-Object { [int]$_.number -eq $lessonNumber } | Select-Object -First 1)
        if ($lesson.Count -eq 0) {
            $lesson = [PSCustomObject]@{ number = $lessonNumber; title = ""; url = $videoUrl }
            $lessons = @($lessons) + @($lesson)
        } else {
            $lesson[0].url = $videoUrl
            $lessons = @($lessons)
        }
        $lessons = @($lessons | Sort-Object number)
        if ($property) {
            $script:courseVideos.$courseId = $lessons
        } else {
            $script:courseVideos | Add-Member -NotePropertyName $courseId -NotePropertyValue $lessons
        }
        Save-CourseVideos
        Send-Json $response 200 @{ courseId = $courseId; lessonNumber = $lessonNumber; url = $videoUrl }; return
    }

    if ($path -eq "/api/admin/users") {
        if ($method -ne "GET" -or -not $session -or $session.role -ne "admin") {
            Send-Json $response 401 @{ error = "অ্যাডমিন লগইন প্রয়োজন।" }; return
        }
        $users = @($script:users | Sort-Object createdAt -Descending | ForEach-Object {
            $item = Get-PublicUser $_
            $item.isOnline = Get-OnlineStatus $_
            $item
        })
        Send-Json $response 200 @{ users = $users }; return
    }

    if ($path -eq "/api/admin/enrollments") {
        if ($method -ne "GET" -or -not $session -or $session.role -ne "admin") {
            Send-Json $response 401 @{ error = "অ্যাডমিন লগইন প্রয়োজন।" }; return
        }
        $enrollments = @(
            foreach ($candidate in $script:users) {
                foreach ($enrollment in @(Get-UserEnrollments $candidate)) {
                    [PSCustomObject]@{
                        userId = $candidate.id
                        studentName = $candidate.name
                        phone = $candidate.phone
                        email = $candidate.email
                        courseId = $enrollment.courseId
                        courseTitle = $enrollment.courseTitle
                        amount = $enrollment.amount
                        paymentMethod = $enrollment.paymentMethod
                        transactionId = $enrollment.transactionId
                        status = $enrollment.status
                        submittedAt = $enrollment.submittedAt
                    }
                }
            }
        ) | Sort-Object submittedAt -Descending
        Send-Json $response 200 @{ enrollments = @($enrollments) }; return
    }

    if ($path -match "^/api/admin/enrollments/([a-fA-F0-9]+)/([a-z0-9-]+)/(approve|cancel)$" -and $method -eq "PUT") {
        if (-not $session -or $session.role -ne "admin") { Send-Json $response 401 @{ error = "অ্যাডমিন লগইন প্রয়োজন।" }; return }
        $course = Get-CourseDetails $Matches[2]
        if (-not $course) { Send-Json $response 404 @{ error = "course পাওয়া যায়নি।" }; return }
        $user = Get-UserById $Matches[1]
        if (-not $user) { Send-Json $response 404 @{ error = "শিক্ষার্থী পাওয়া যায়নি।" }; return }
        $courseEnrollments = @(Get-UserEnrollments $user) | Where-Object { $_.courseId -eq $Matches[2] }
        if (-not $courseEnrollments) { Send-Json $response 404 @{ error = "payment record পাওয়া যায়নি।" }; return }
        $enrollment = @($courseEnrollments | Where-Object { $_.status -eq "pending" } | Select-Object -First 1)
        if (-not $enrollment) { Send-Json $response 409 @{ error = "এই course-এর payment আগেই review করা হয়েছে।" }; return }
        $enrollment = $enrollment[0]
        $reviewedAt = [DateTime]::UtcNow.ToString("o")
        if ($Matches[3] -eq "approve") {
            $enrollment.status = "approved"
            if ($enrollment.PSObject.Properties.Name -contains "approvedAt") {
                $enrollment.approvedAt = $reviewedAt
            } else {
                $enrollment | Add-Member -NotePropertyName approvedAt -NotePropertyValue $reviewedAt
            }
        } else {
            $enrollment.status = "cancelled"
            if ($enrollment.PSObject.Properties.Name -contains "cancelledAt") {
                $enrollment.cancelledAt = $reviewedAt
            } else {
                $enrollment | Add-Member -NotePropertyName cancelledAt -NotePropertyValue $reviewedAt
            }
        }
        Save-Users
        Send-Json $response 200 @{ enrollment = $enrollment }; return
    }

    if ($path -match "^/api/admin/users/([a-fA-F0-9]+)/status$" -and $method -eq "PUT") {
        if (-not $session -or $session.role -ne "admin") { Send-Json $response 401 @{ error = "অ্যাডমিন লগইন প্রয়োজন।" }; return }
        $user = Get-UserById $Matches[1]
        if (-not $user) { Send-Json $response 404 @{ error = "ব্যবহারকারী পাওয়া যায়নি।" }; return }
        $body = Read-Json $request
        $user.isActive = [bool]$body.isActive
        if (-not $user.isActive) {
            foreach ($token in @($script:sessions.Keys)) {
                if ($script:sessions[$token].role -eq "user" -and $script:sessions[$token].userId -eq $user.id) {
                    $script:sessions.Remove($token)
                }
            }
        }
        Save-Users
        Send-Json $response 200 @{ user = (Get-PublicUser $user) }; return
    }

    if ($path.StartsWith("/api/")) {
        Send-Json $response 404 @{ error = "API endpoint পাওয়া যায়নি।" }; return
    }

    Send-Json $response 404 @{ error = "পৃষ্ঠা পাওয়া যায়নি।" }
}

function Handle-Static($request, $response) {
    $urlPath = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath)
    if ($urlPath -eq "/healthz") {
        Send-Empty $response 200
        return
    }
    if ($urlPath -eq "/") {
        $response.StatusCode = 302
        $response.RedirectLocation = "/HTML/index.html"
        $response.ContentLength64 = 0
        return
    }
    $allowed = @("/HTML/", "/CSS/", "/JS/", "/Images/", "/Mentor's/", "/admin/", "/Videos/")
    $isAllowed = $false
    foreach ($prefix in $allowed) {
        if ($urlPath.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) { $isAllowed = $true; break }
    }
    if (-not $isAllowed -or $urlPath.Split("/") -contains "..") {
        Send-Json $response 404 @{ error = "পৃষ্ঠা পাওয়া যায়নি।" }; return
    }
    $protectedCourseId = Get-ProtectedCourseId $urlPath
    if ($protectedCourseId) {
        $session = Get-Session $request
        if (-not $session -or $session.role -ne "user") {
            $response.StatusCode = 302
            $response.RedirectLocation = "/HTML/login.html"
            $response.ContentLength64 = 0
            return
        }
        $user = Get-UserById $session.userId
        $courseApproved = $false
        if ($user -and $user.isActive) {
            foreach ($enrollment in @(Get-UserEnrollments $user)) {
                if ($enrollment.courseId -eq $protectedCourseId -and $enrollment.status -eq "approved") {
                    $courseApproved = $true
                    break
                }
            }
        }
        if (-not $courseApproved) {
            $response.StatusCode = 302
            $response.RedirectLocation = "/HTML/my-courses.html"
            $response.ContentLength64 = 0
            return
        }
    }
    $relative = $urlPath.TrimStart("/").Replace("/", [System.IO.Path]::DirectorySeparatorChar)
    $filePath = [System.IO.Path]::GetFullPath((Join-Path $rootPath $relative))
    if ($urlPath.StartsWith("/Videos/", [System.StringComparison]::OrdinalIgnoreCase)) {
        $videoRelative = $urlPath.Substring("/Videos/".Length).Replace("/", [System.IO.Path]::DirectorySeparatorChar)
        $storedVideoPath = [System.IO.Path]::GetFullPath((Join-Path $videoStoragePath $videoRelative))
        if ($storedVideoPath.StartsWith($videoStoragePath + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase) -and
            (Test-Path -LiteralPath $storedVideoPath -PathType Leaf)) {
            $filePath = $storedVideoPath
        }
    }
    $isInSiteRoot = $filePath.StartsWith($rootPath + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)
    $isInVideoStorage = $filePath.StartsWith($videoStoragePath + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)
    if ((-not $isInSiteRoot -and -not $isInVideoStorage) -or -not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
        Send-Json $response 404 @{ error = "পৃষ্ঠা পাওয়া যায়নি।" }; return
    }
    $mime = @{
        ".html" = "text/html; charset=utf-8"
        ".css" = "text/css; charset=utf-8"
        ".js" = "application/javascript; charset=utf-8"
        ".jpg" = "image/jpeg"
        ".jpeg" = "image/jpeg"
        ".png" = "image/png"
        ".svg" = "image/svg+xml"
        ".webp" = "image/webp"
        ".ico" = "image/x-icon"
        ".mp4" = "video/mp4"
        ".webm" = "video/webm"
        ".ogv" = "video/ogg"
        ".mov" = "video/quicktime"
    }
    $extension = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
    if (-not $mime.ContainsKey($extension)) { Send-Json $response 404 @{ error = "পৃষ্ঠা পাওয়া যায়নি।" }; return }
    $bytes = [System.IO.File]::ReadAllBytes($filePath)
    $response.StatusCode = 200
    $response.ContentType = $mime[$extension]
    if ($extension -in @(".html", ".css", ".js", ".json")) {
        $response.Headers.Add("Cache-Control", "no-store, no-cache, must-revalidate")
    }
    $response.ContentLength64 = $bytes.Length
    if ($request.HttpMethod -ne "HEAD") {
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
    }
}

$listener.Start()
Write-Host "PURE ACADEMY server running at $listenPrefix"
Write-Host "Admin username: $adminUsername"
Write-Host "User data is stored privately in $dataPath"

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $context.Response.Headers.Add("X-Content-Type-Options", "nosniff")
        $context.Response.Headers.Add("X-Frame-Options", "DENY")
        $context.Response.Headers.Add("Referrer-Policy", "strict-origin-when-cross-origin")
        try {
            if ($context.Request.Url.AbsolutePath.StartsWith("/api/")) {
                Handle-Api $context.Request $context.Response
            } else {
                Handle-Static $context.Request $context.Response
            }
        } catch {
            [Console]::Error.WriteLine("Request failed: " + $_.Exception.Message)
            if ($context.Response.OutputStream.CanWrite) {
                try {
                    Send-Json $context.Response 500 @{ error = "সার্ভারে সমস্যা হয়েছে। অনুগ্রহ করে পরে চেষ্টা করুন।" }
                } catch {
                    [Console]::Error.WriteLine("Could not send request error: " + $_.Exception.Message)
                }
            }
        } finally {
            $context.Response.Close()
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
