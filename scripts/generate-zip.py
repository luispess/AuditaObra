import os
import zipfile

def generate_zip():
    zip_path = os.path.join("public", "AuditaObra-projeto-completo.zip")
    exclude_dirs = {"node_modules", ".git", "dist", ".aistudio", "dev-dist", ".gradle", "build"}
    exclude_extensions = {".zip", ".pyc", ".DS_Store"}
    exclude_files = {"copiloto.db-wal", "copiloto.db-shm"}

    os.makedirs("public", exist_ok=True)
    count = 0

    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for root, dirs, files in os.walk("."):
            dirs[:] = [d for d in dirs if d not in exclude_dirs and not d.startswith(".aistudio")]
            for file in files:
                if file in exclude_files:
                    continue
                ext = os.path.splitext(file)[1].lower()
                if ext in exclude_extensions:
                    continue
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, ".")
                if rel_path.startswith("public" + os.sep + "AuditaObra-"):
                    continue
                z.write(full_path, arcname=rel_path)
                count += 1

    size_mb = os.path.getsize(zip_path) / (1024 * 1024)
    print(f"ZIP gerado com sucesso em '{zip_path}' com {count} arquivos ({size_mb:.2f} MB)")

if __name__ == "__main__":
    generate_zip()
