import browser from "webextension-polyfill";

browser.tabs.query({ active: true }).then((tabs) => {
    tabs.forEach((tab) => {
        browser.tabs.reload(tab.id, {
            bypassCache: false,
        });
    });
});
