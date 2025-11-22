const CLIENT_ID = "<SECRET>";

function generateRandomString(length) {
    const possible = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const values = window.crypto.getRandomValues(new Uint8Array(length));
    return values.reduce((acc, x) => acc + possible[x % possible.length], "");
}

async function sha256(plain) {
    const encoder = new TextEncoder();
    const data = encoder.encode(plain);
    return await window.crypto.subtle.digest("SHA-256", data);
}

function base64encode(input) {
    return btoa(String.fromCharCode(...new Uint8Array(input)))
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
}

function stripQuery(url) {
    const parsed = URL.parse(url);
    parsed.search = "";
    return parsed.toString()
}

async function authorize() {
    const accessToken = localStorage.getItem("accessToken");
    if (accessToken) {
        document.getElementById("authentication").innerText = "Authenticated";
        return accessToken;
    }

    const secret = localStorage.getItem("secret");
    if (!secret) {
        return undefined;
    }

    const query = new URLSearchParams(window.location.search);
    const error = query.get("error");
    if (error) {
        window.localStorage.removeItem("secret");
        document.getElementById("authentication").innerText = `Authentication failed: ${query.error}`;
        return undefined;
    }

    const code = query.get("code");
    if (!code) {
        window.localStorage.removeItem("secret");
        document.getElementById("authentication").innerText = "Authentication failed: no code in query";
        return undefined;
    }

    const response = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        headers: {"Content-Type": "application/x-www-form-urlencoded"},
        body: new URLSearchParams({
            client_id: CLIENT_ID,
            grant_type: "authorization_code",
            code: code,
            redirect_uri: stripQuery(window.location.href),
            code_verifier: secret,
        })
    });

    if (!response.ok) {
        const data = await response.json();
        window.localStorage.removeItem("secret");
        document.getElementById("authentication").innerText = `Authentication failed: ${data.error ?? response.status}`;
        return undefined;
    }

    const data = await response.json();
    localStorage.setItem("accessToken", data.access_token);
    if (data.refresh_token) {
        localStorage.setItem("refreshToken", data.refresh_token);
    }

    document.getElementById("authentication").innerText = "Authenticated";
    return data.access_token;
}

async function authenticate() {
    const accessToken = await authorize();
    if (accessToken) {
        return accessToken;
    }

    const refreshToken = localStorage.getItem("refreshToken")
    if (refreshToken) {
        const response = await fetch("https://accounts.spotify.com/api/token", {
            method: "POST",
            headers: {"Content-Type": "application/x-www-form-urlencoded"},
            body: new URLSearchParams({
                client_id: CLIENT_ID,
                grant_type: "refresh_token",
                refresh_token: refreshToken,
            })
        });

        if (response.ok) {
            const data = await response.json();
            localStorage.setItem("accessToken", data.access_token);
            if (data.refresh_token) {
                localStorage.setItem("refreshToken", data.refresh_token);
            }
            return data.access_token;
        }
    }

    const secret = generateRandomString(64);
    window.localStorage.setItem("secret", secret);

    const url = new URL("https://accounts.spotify.com/authorize");
    url.search = new URLSearchParams({
        response_type: "code",
        client_id: CLIENT_ID,
        scope: "user-read-playback-state user-modify-playback-state",
        code_challenge_method: "S256",
        code_challenge: base64encode(await sha256(secret)),
        redirect_uri: stripQuery(window.location.href),
    }).toString();

    window.location.href = url.toString();
}

window.addEventListener("load", () => authorize().then());

async function set(id) {
    const accessToken = localStorage.getItem("accessToken");
    if (!accessToken) {
        document.getElementById("error").innerText = "Unauthenticated!";
        return;
    }

    const response = await fetch("https://api.spotify.com/v1/me/player", {
        method: "GET",
        headers: {"Authorization": `Bearer ${accessToken}`},
    });

    if (!response.ok) {
        const data = await response.json();
        document.getElementById("error").innerText = `Error: ${data?.error?.message ?? response.status}`;
    }

    const data = await response.json();
    document.getElementById(id).value = data.progress_ms;
}

async function restart() {
    const accessToken = localStorage.getItem("accessToken");
    if (!accessToken) {
        document.getElementById("error").innerText = "Unauthenticated!";
        return;
    }

    const start = parseInt(document.getElementById("start").value);
    if (isNaN(start)) {
        document.getElementById("error").innerText = "Start position is unset!";
        return;
    }

    const response = await fetch(`https://api.spotify.com/v1/me/player/seek?position_ms=${start}`, {
        method: "PUT",
        headers: {
            "Authorization": `Bearer ${accessToken}`,
            "Content-Type": "application/json",
        }
    });

    if (!response.ok) {
        const data = await response.json();
        document.getElementById("error").innerText = `Error: ${data?.error?.message ?? response.status}`;
    }
}

function loop() {
    if (document.getElementById("loop").checked) {
        const start = parseInt(document.getElementById("start").value);
        if (isNaN(start)) {
            document.getElementById("error").innerText = "Start position is unset!";
            return;
        }

        const end = parseInt(document.getElementById("end").value);
        if (isNaN(start)) {
            document.getElementById("error").innerText = "End position is unset!";
            return;
        }

        restart().then();
        loop.id = setTimeout(loop, end - start)
    } else {
        clearTimeout(loop.id);
    }
}

function clear() {
    document.getElementById("error").value = "";
}
