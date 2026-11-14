#!/usr/bin/env python3
# Run Maven with the Java version installed for this ARIA workspace.
import json  # Read the tool locations saved during setup.
import os  # Copy the current environment for the child process.
from pathlib import Path  # Build paths without depending on the current terminal folder.
import subprocess  # Start Maven and preserve its output.
import sys  # Forward command arguments and the exit status.

project = Path(__file__).resolve().parents[1]  # Locate the ARIA project folder.
workspace = project.parents[1]  # Locate the workspace containing outputs and work.
paths_file = workspace / 'work' / 'toolchain' / 'paths.json'  # Find the local tool settings.
if not paths_file.exists():  # Explain missing tools before trying to run them.
    sys.exit('Local tools are not installed here. See docs/00-setup-progress.md.')  # Stop with a clear message.
paths = json.loads(paths_file.read_text())  # Load the Java and Maven installation locations.
environment = dict(os.environ)  # Keep normal environment settings for this command.
environment['JAVA_HOME'] = paths['java_home']  # Use Java 17 for this process only.
arguments = sys.argv[1:] or ['--version']  # Show tool versions unless a build command was supplied.
command = [str(Path(paths['maven_home']) / 'bin' / 'mvn'), *arguments]  # Pass arguments directly, without a shell.
result = subprocess.run(command, cwd=project / 'aria-mule', env=environment)  # Run from the ARIA Mule app folder.
sys.exit(result.returncode)  # Report success or failure exactly as Maven did.
