import AppKit
import SafariServices

let extensionBundleIdentifier = "com.sebelahan.safari.extension"

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow!
    private var statusDot: NSView!
    private var statusLabel: NSTextField!
    private var timer: Timer?

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        buildWindow()
        refreshExtensionState()
        checkCoreUpdate()
        timer = Timer.scheduledTimer(withTimeInterval: 1.8, repeats: true) { [weak self] _ in
            self?.refreshExtensionState()
        }
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationWillTerminate(_ notification: Notification) {
        timer?.invalidate()
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        refreshExtensionState()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    private func buildMenu() {
        let mainMenu = NSMenu()
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Keluar dari Sebelahan", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        NSApp.mainMenu = mainMenu
    }

    private func buildWindow() {
        let rect = NSRect(x: 0, y: 0, width: 470, height: 420)
        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Sebelahan untuk Safari"
        window.center()
        window.isReleasedWhenClosed = false
        window.backgroundColor = NSColor(srgbRed: 0.24, green: 0.03, blue: 0.09, alpha: 1.0)
        window.appearance = NSAppearance(named: .darkAqua)

        let root = NSView(frame: rect)
        window.contentView = root

        let iconView = NSImageView(frame: NSRect(x: 28, y: 334, width: 56, height: 56))
        iconView.image = NSApp.applicationIconImage
        iconView.imageScaling = .scaleProportionallyUpOrDown
        root.addSubview(iconView)

        let title = makeLabel("Sebelahan untuk Safari", size: 22, weight: .bold, color: NSColor(srgbRed: 1.0, green: 0.69, blue: 0.78, alpha: 1.0))
        title.frame = NSRect(x: 96, y: 360, width: 346, height: 30)
        root.addSubview(title)

        let subtitle = makeLabel("Tombol Create Party & sidebar langsung menyatu di 1 tab Netflix, Disney+, YouTube, dan lainnya.", size: 12.5, weight: .regular, color: NSColor(srgbRed: 0.97, green: 0.89, blue: 0.92, alpha: 0.88))
        subtitle.frame = NSRect(x: 96, y: 326, width: 346, height: 34)
        subtitle.maximumNumberOfLines = 2
        root.addSubview(subtitle)

        // Kartu status ekstensi
        let statusBox = NSView(frame: NSRect(x: 28, y: 274, width: 414, height: 38))
        statusBox.wantsLayer = true
        statusBox.layer?.backgroundColor = NSColor(srgbRed: 0.16, green: 0.02, blue: 0.06, alpha: 1.0).cgColor
        statusBox.layer?.cornerRadius = 10
        root.addSubview(statusBox)

        statusDot = NSView(frame: NSRect(x: 14, y: 14, width: 10, height: 10))
        statusDot.wantsLayer = true
        statusDot.layer?.cornerRadius = 5
        statusDot.layer?.backgroundColor = NSColor.systemOrange.cgColor
        statusBox.addSubview(statusDot)

        statusLabel = makeLabel("Memeriksa status ekstensi di Safari…", size: 13, weight: .semibold, color: .white)
        statusLabel.frame = NSRect(x: 34, y: 10, width: 366, height: 18)
        statusBox.addSubview(statusLabel)

        // Tombol utama: buka Pengaturan Ekstensi Safari
        let openPrefsBtn = NSButton(title: "Buka Pengaturan Ekstensi Safari", target: self, action: #selector(openSafariPrefs))
        openPrefsBtn.frame = NSRect(x: 28, y: 218, width: 256, height: 40)
        openPrefsBtn.bezelStyle = .rounded
        openPrefsBtn.wantsLayer = true
        openPrefsBtn.contentTintColor = .white
        openPrefsBtn.bezelColor = NSColor(srgbRed: 1.0, green: 0.36, blue: 0.18, alpha: 1.0)
        openPrefsBtn.font = .systemFont(ofSize: 13.5, weight: .bold)
        root.addSubview(openPrefsBtn)

        let openSiteBtn = NSButton(title: "Buka Sebelahan", target: self, action: #selector(openSebelahan))
        openSiteBtn.frame = NSRect(x: 294, y: 218, width: 148, height: 40)
        openSiteBtn.bezelStyle = .rounded
        openSiteBtn.font = .systemFont(ofSize: 13, weight: .semibold)
        root.addSubview(openSiteBtn)

        // Panduan singkat 3 langkah
        let guideBox = NSView(frame: NSRect(x: 28, y: 24, width: 414, height: 176))
        guideBox.wantsLayer = true
        guideBox.layer?.backgroundColor = NSColor(srgbRed: 0.16, green: 0.02, blue: 0.06, alpha: 0.85).cgColor
        guideBox.layer?.cornerRadius = 12
        root.addSubview(guideBox)

        let guideTitle = makeLabel("Langkah aktifkan di Safari (sekali saja):", size: 13, weight: .bold, color: NSColor(srgbRed: 1.0, green: 0.69, blue: 0.78, alpha: 1.0))
        guideTitle.frame = NSRect(x: 16, y: 144, width: 382, height: 18)
        guideBox.addSubview(guideTitle)

        let steps = """
        1. Klik "Buka Pengaturan Ekstensi Safari" di atas.
        2. Jika belum muncul di daftar (versi gratis tanpa biaya Apple): buka tab Advanced → centang "Show features for web developers", lalu di menu atas Safari klik Develop → Allow Unsigned Extensions.
        3. Kembali ke tab Extensions, centang "Sebelahan — Nonton Bareng", pilih "Always Allow on Every Website", lalu buka sebelahan.com/start.
        """
        let guideText = makeLabel(steps, size: 11.8, weight: .regular, color: NSColor(srgbRed: 0.97, green: 0.89, blue: 0.92, alpha: 0.92))
        guideText.frame = NSRect(x: 16, y: 12, width: 382, height: 128)
        guideText.maximumNumberOfLines = 9
        guideBox.addSubview(guideText)

        window.makeKeyAndOrderFront(nil)
    }

    private func makeLabel(_ text: String, size: CGFloat, weight: NSFont.Weight, color: NSColor) -> NSTextField {
        let label = NSTextField(wrappingLabelWithString: text)
        label.font = .systemFont(ofSize: size, weight: weight)
        label.textColor = color
        label.isEditable = false
        label.isSelectable = false
        label.drawsBackground = false
        label.isBezeled = false
        return label
    }

    private func checkCoreUpdate() {
        let localVer = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0.0"
        guard let url = URL(string: "https://sebelahan.com/api/ext/version") else { return }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let data = data,
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let remoteVer = obj["version"] as? String,
                  remoteVer != localVer else { return }
            DispatchQueue.main.async {
                self?.statusDot.layer?.backgroundColor = NSColor.systemBlue.cgColor
                self?.statusLabel.stringValue = "Versi baru v\(remoteVer) tersedia — jalankan ulang 1 perintah Terminal"
            }
        }.resume()
    }

    private func refreshExtensionState() {
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionBundleIdentifier) { [weak self] state, error in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if let state = state, state.isEnabled {
                    self.statusDot.layer?.backgroundColor = NSColor.systemGreen.cgColor
                    self.statusLabel.stringValue = "Aktif di Safari — siap nonton nyatu di 1 tab!"
                } else {
                    self.statusDot.layer?.backgroundColor = NSColor.systemOrange.cgColor
                    self.statusLabel.stringValue = "Belum aktif — klik tombol di bawah untuk mengaktifkan"
                }
            }
        }
    }

    @objc private func openSafariPrefs() {
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionBundleIdentifier) { error in
            if error != nil {
                DispatchQueue.main.async {
                    if let safariURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Safari") {
                        NSWorkspace.shared.openApplication(at: safariURL, configuration: NSWorkspace.OpenConfiguration())
                    }
                }
            }
        }
    }

    @objc private func openSebelahan() {
        if let url = URL(string: "https://sebelahan.com/start") {
            if let safariURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Safari") {
                NSWorkspace.shared.open([url], withApplicationAt: safariURL, configuration: NSWorkspace.OpenConfiguration())
            } else {
                NSWorkspace.shared.open(url)
            }
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
