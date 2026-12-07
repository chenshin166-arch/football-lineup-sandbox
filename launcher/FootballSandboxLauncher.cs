using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Football Lineup Sandbox Desktop Launcher")]
[assembly: AssemblyDescription("足球连麦阵容大比拼沙盒 独立桌面封装端（含热更新渠道）")]
[assembly: AssemblyProduct("Football Lineup Sandbox")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace FootballSandboxLauncher
{
    internal static class Program
    {
        public const int RESTART_EXIT_CODE = 42;

        [System.Runtime.InteropServices.DllImport("kernel32.dll")]
        private static extern bool AttachConsole(int dwProcessId);

        [System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
        private static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);

        [System.Runtime.InteropServices.DllImport("kernel32.dll")]
        private static extern bool SetInformationJobObject(IntPtr hJob, int infoType, IntPtr lpJobObjectInfo, uint cbJobObjectInfoLength);

        [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

        private static IntPtr _jobHandle = IntPtr.Zero;

        private static void BindChildProcessToJob(Process proc)
        {
            try
            {
                if (_jobHandle == IntPtr.Zero)
                {
                    _jobHandle = CreateJobObject(IntPtr.Zero, null);
                    int length = 144; // sizeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION) on x64
                    IntPtr infoPtr = System.Runtime.InteropServices.Marshal.AllocHGlobal(length);
                    for (int i = 0; i < length; i++) System.Runtime.InteropServices.Marshal.WriteByte(infoPtr, i, 0);
                    System.Runtime.InteropServices.Marshal.WriteInt32(infoPtr, 16, 0x2000); // LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                    SetInformationJobObject(_jobHandle, 9, infoPtr, (uint)length);
                    System.Runtime.InteropServices.Marshal.FreeHGlobal(infoPtr);
                }
                AssignProcessToJobObject(_jobHandle, proc.Handle);
            }
            catch { }
        }

        private static void InitCliConsole()
        {
            try { AttachConsole(-1); } catch { }
            try { Console.OutputEncoding = Encoding.UTF8; } catch { }
        }

        [STAThread]
        private static int Main(string[] args)
        {
            string appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
            Directory.SetCurrentDirectory(appDir);

            if (args.Length > 0)
            {
                string flag = args[0].Trim().ToLowerInvariant();
                if (flag == "--status")
                {
                    InitCliConsole();
                    Console.WriteLine(BuildStatusJson(appDir));
                    return 0;
                }
                if (flag == "--update" || flag == "--check-update")
                {
                    InitCliConsole();
                    return RunCliUpdate(appDir, flag == "--update");
                }
                if (flag == "--headless")
                {
                    InitCliConsole();
                    return RunHeadlessSupervisor(appDir);
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new LauncherForm(appDir));
            return 0;
        }

        public static string ResolveNodeBinary(string appDir)
        {
            string bundled = Path.Combine(appDir, "runtime", "node.exe");
            if (File.Exists(bundled)) return bundled;
            return "node.exe";
        }

        public static string BuildStatusJson(string appDir)
        {
            string versionFile = Path.Combine(appDir, "version.json");
            string verJson = File.Exists(versionFile)
                ? File.ReadAllText(versionFile, Encoding.UTF8).Trim()
                : "{\"version\":\"0.1.0\",\"runtime\":\"exe\"}";
            string nodePath = ResolveNodeBinary(appDir).Replace("\\", "\\\\");
            string dbPath = Path.Combine(appDir, "server", "data", "sandbox.sqlite").Replace("\\", "\\\\");
            bool healthy = CheckHealth("http://127.0.0.1:3187/api/health");
            return string.Format(
                "{{\"exeLauncher\":true,\"serverRunning\":{0},\"nodeBinary\":\"{1}\",\"dbPath\":\"{2}\",\"versionInfo\":{3}}}",
                healthy ? "true" : "false",
                nodePath,
                dbPath,
                verJson
            );
        }

        public static bool CheckHealth(string url)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Timeout = 1500;
                using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
                {
                    return (int)res.StatusCode == 200;
                }
            }
            catch
            {
                return false;
            }
        }
        public static string PostJson(string url, string jsonBody)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "POST";
            req.ContentType = "application/json";
            req.Timeout = 120000;
            byte[] bytes = Encoding.UTF8.GetBytes(jsonBody ?? "{}");
            req.ContentLength = bytes.Length;
            using (Stream s = req.GetRequestStream())
            {
                s.Write(bytes, 0, bytes.Length);
            }
            using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
            using (StreamReader sr = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
            {
                return sr.ReadToEnd();
            }
        }

        public static int RunCliUpdate(string appDir, bool applyNow)
        {
            try
            {
                if (CheckHealth("http://127.0.0.1:3187/api/health"))
                {
                    string endpoint = applyNow
                        ? "http://127.0.0.1:3187/api/admin/update/apply"
                        : "http://127.0.0.1:3187/api/admin/update/check";
                    Console.WriteLine(PostJson(endpoint, "{}"));
                    return 0;
                }
                string updatesDir = Path.Combine(appDir, "updates");
                if (!Directory.Exists(updatesDir)) Directory.CreateDirectory(updatesDir);
                string[] zips = Directory.GetFiles(updatesDir, "*.zip");
                if (zips.Length > 0 && applyNow)
                {
                    ApplyOfflineZip(appDir, zips[0]);
                    Console.WriteLine("{\"success\":true,\"channel\":\"offline_zip\",\"message\":\"已离线应用更新包\"}");
                    return 0;
                }
                Console.WriteLine("{\"hasUpdate\":" + (zips.Length > 0 ? "true" : "false") + ",\"offlineZipCount\":" + zips.Length + "}");
                return 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex.Message);
                return 1;
            }
        }

        public static void ApplyOfflineZip(string appDir, string zipPath)
        {
            string dbPath = Path.Combine(appDir, "server", "data", "sandbox.sqlite");
            if (File.Exists(dbPath))
            {
                string backupDir = Path.Combine(appDir, "server", "data", "backups");
                Directory.CreateDirectory(backupDir);
                string bak = Path.Combine(backupDir, "sandbox-pre-exe-update-" + DateTime.Now.ToString("yyyyMMddHHmmss") + ".sqlite");
                File.Copy(dbPath, bak, true);
            }
            string tempExtract = Path.Combine(appDir, ".tmp", "exe-update-extract");
            if (Directory.Exists(tempExtract)) Directory.Delete(tempExtract, true);
            Directory.CreateDirectory(tempExtract);
            ZipFile.ExtractToDirectory(zipPath, tempExtract);
            CopyDirectoryFiltered(tempExtract, appDir);
            string appliedDir = Path.Combine(appDir, "updates", "applied");
            Directory.CreateDirectory(appliedDir);
            string destZip = Path.Combine(appliedDir, Path.GetFileName(zipPath));
            if (File.Exists(destZip)) File.Delete(destZip);
            File.Move(zipPath, destZip);
        }

        private static void CopyDirectoryFiltered(string sourceDir, string targetDir)
        {
            Directory.CreateDirectory(targetDir);
            foreach (string file in Directory.GetFiles(sourceDir))
            {
                string name = Path.GetFileName(file);
                if (name.EndsWith(".sqlite") || name.EndsWith(".sqlite-wal") || name.EndsWith(".sqlite-shm")) continue;
                File.Copy(file, Path.Combine(targetDir, name), true);
            }
            foreach (string subDir in Directory.GetDirectories(sourceDir))
            {
                string dirName = Path.GetFileName(subDir);
                if (string.Equals(dirName, "data", StringComparison.OrdinalIgnoreCase)) continue;
                CopyDirectoryFiltered(subDir, Path.Combine(targetDir, dirName));
            }
        }
        public static Process StartServerProcess(string appDir, DataReceivedEventHandler onOutput)
        {
            string nodeExe = ResolveNodeBinary(appDir);
            string entry = Path.Combine(appDir, "dist", "server", "index.js");
            ProcessStartInfo psi = new ProcessStartInfo(nodeExe, "\"" + entry + "\"");
            psi.WorkingDirectory = appDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;
            psi.EnvironmentVariables["NODE_ENV"] = "production";
            psi.EnvironmentVariables["SANDBOX_EXE_LAUNCHER"] = "1";
            psi.EnvironmentVariables["ENABLE_ISOLATED_PORTS"] = "1";
            if (string.IsNullOrEmpty(psi.EnvironmentVariables["PORT"])) psi.EnvironmentVariables["PORT"] = "3187";
            if (string.IsNullOrEmpty(psi.EnvironmentVariables["STAGE_PORT"])) psi.EnvironmentVariables["STAGE_PORT"] = "6187";
            if (string.IsNullOrEmpty(psi.EnvironmentVariables["ADMIN_PORT"])) psi.EnvironmentVariables["ADMIN_PORT"] = "6188";
            Process proc = new Process();
            proc.StartInfo = psi;
            proc.EnableRaisingEvents = true;
            if (onOutput != null)
            {
                proc.OutputDataReceived += onOutput;
                proc.ErrorDataReceived += onOutput;
            }
            proc.Start();
            BindChildProcessToJob(proc);
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
            return proc;
        }

        public static int RunHeadlessSupervisor(string appDir)
        {
            while (true)
            {
                Process proc = StartServerProcess(appDir, (s, e) => { if (e.Data != null) Console.WriteLine(e.Data); });
                proc.WaitForExit();
                if (proc.ExitCode == RESTART_EXIT_CODE)
                {
                    Console.WriteLine("[EXE Supervisor] 检测到热更新完成信号(42)，正在自动重启服务...");
                    Thread.Sleep(500);
                    continue;
                }
                return proc.ExitCode;
            }
        }
    }

    internal sealed class LauncherForm : Form
    {
        private readonly string _appDir;
        private Process _serverProc;
        private bool _isClosing;
        private readonly Label _statusLabel;
        private readonly Label _portsLabel;
        private readonly TextBox _logBox;
        private readonly NotifyIcon _trayIcon;

        public LauncherForm(string appDir)
        {
            _appDir = appDir;
            Text = "足球连麦阵容大比拼沙盒 · 独立桌面控制台 (Football Sandbox EXE)";
            Size = new Size(680, 460);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(12, 20, 28);
            ForeColor = Color.FromArgb(236, 253, 245);
            Font = new Font("Microsoft YaHei UI", 9.5F, FontStyle.Regular);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            Label title = new Label { Text = "⚽ 足球连麦阵容大比拼模拟沙盒 (Windows EXE 独立封装端)", Location = new Point(20, 16), Size = new Size(620, 28), Font = new Font("Microsoft YaHei UI", 12F, FontStyle.Bold), ForeColor = Color.FromArgb(251, 191, 36) };
            _statusLabel = new Label { Text = "服务状态：正在启动本地沙盒引擎...", Location = new Point(20, 48), Size = new Size(620, 22), ForeColor = Color.FromArgb(52, 211, 153) };
            _portsLabel = new Label { Text = "监听地址：主舞台 http://127.0.0.1:6187/ (或 :3187)  |  导播后台 http://127.0.0.1:6188/ (或 :3187/admin)", Location = new Point(20, 72), Size = new Size(620, 22), ForeColor = Color.FromArgb(148, 163, 184) };

            Button btnStage = CreateButton("🏟️ 打开主舞台 (:6187)", new Point(20, 106), Color.FromArgb(16, 185, 129), (s, e) => OpenUrl("http://127.0.0.1:6187/", "http://127.0.0.1:3187/"));
            Button btnAdmin = CreateButton("🎛️ 打开导播后台 (:6188)", new Point(176, 106), Color.FromArgb(217, 119, 6), (s, e) => OpenUrl("http://127.0.0.1:6188/", "http://127.0.0.1:3187/admin"));
            Button btnUpdate = CreateButton("🔄 检查并一键更新", new Point(332, 106), Color.FromArgb(14, 116, 144), (s, e) => TriggerGuiUpdate());
            Button btnData = CreateButton("📂 数据与更新目录", new Point(488, 106), Color.FromArgb(51, 65, 85), (s, e) => Process.Start("explorer.exe", Path.Combine(_appDir, "server", "data")));

            _logBox = new TextBox { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Location = new Point(20, 154), Size = new Size(624, 245), BackColor = Color.FromArgb(6, 11, 16), ForeColor = Color.FromArgb(167, 243, 208), Font = new Font("Consolas", 9F), BorderStyle = BorderStyle.FixedSingle };
            Controls.AddRange(new Control[] { title, _statusLabel, _portsLabel, btnStage, btnAdmin, btnUpdate, btnData, _logBox });

            _trayIcon = new NotifyIcon { Text = "足球连麦阵容大比拼沙盒", Icon = SystemIcons.Application, Visible = true };
            _trayIcon.DoubleClick += (s, e) => { Show(); WindowState = FormWindowState.Normal; Activate(); };
            Load += (s, e) => StartOrAttachServer();
            FormClosing += OnFormClosing;
        }

        private Button CreateButton(string text, Point pt, Color bg, EventHandler onClick)
        {
            Button b = new Button { Text = text, Location = pt, Size = new Size(148, 36), BackColor = bg, ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
            b.FlatAppearance.BorderSize = 0;
            b.Click += onClick;
            return b;
        }

        private void AppendLog(string msg)
        {
            if (IsDisposed) return;
            if (InvokeRequired) { BeginInvoke(new Action<string>(AppendLog), msg); return; }
            _logBox.AppendText("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + msg + Environment.NewLine);
        }

        private void StartOrAttachServer()
        {
            if (Program.CheckHealth("http://127.0.0.1:3187/api/health"))
            {
                _statusLabel.Text = "服务状态：运行中（已连接现有沙盒服务实例）";
                AppendLog("检测到本地沙盒服务已在运行 (http://127.0.0.1:3187)。");
                return;
            }
            try
            {
                _serverProc = Program.StartServerProcess(_appDir, (s, e) => { if (e.Data != null) AppendLog(e.Data); });
                _serverProc.Exited += (s, e) =>
                {
                    if (_isClosing) return;
                    if (_serverProc != null && _serverProc.ExitCode == Program.RESTART_EXIT_CODE)
                    {
                        AppendLog("热更新完成，正在自动重启沙盒服务...");
                        BeginInvoke(new Action(StartOrAttachServer));
                    }
                };
                _statusLabel.Text = "服务状态：运行中 (PID: " + _serverProc.Id + ") · 数据库与更新渠道已就绪";
                AppendLog("沙盒后端服务已启动，支持热更新渠道与双端口隔离。");
            }
            catch (Exception ex) { _statusLabel.Text = "启动失败: " + ex.Message; AppendLog("错误: " + ex.Message); }
        }

        private void OpenUrl(string preferred, string fallback)
        {
            string target = Program.CheckHealth(preferred + "api/health") ? preferred : fallback;
            Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
        }

        private void TriggerGuiUpdate()
        {
            AppendLog("正在检查更新渠道 (Git源码工作区 / 离线更新包 / 远端Manifest)...");
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    string checkRes = Program.PostJson("http://127.0.0.1:3187/api/admin/update/check", "{}");
                    AppendLog("检查结果: " + checkRes);
                    string applyRes = Program.PostJson("http://127.0.0.1:3187/api/admin/update/apply", "{}");
                    AppendLog("更新执行结果: " + applyRes);
                }
                catch (Exception ex) { AppendLog("更新异常: " + ex.Message); }
            });
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            _isClosing = true;
            _trayIcon.Visible = false;
            try { if (_serverProc != null && !_serverProc.HasExited) _serverProc.Kill(); } catch { }
        }
    }
}
