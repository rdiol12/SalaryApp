require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

# The command engine (ios_system, BSD-3) is downloaded once, checked against
# fixed checksums, by scripts/fetch-ios-system.js.
frameworks_dir = File.join(__dir__, 'Frameworks')
unless File.exist?(File.join(frameworks_dir, 'ios_system.xcframework'))
  script = File.expand_path(File.join(__dir__, '..', '..', '..', 'scripts', 'fetch-ios-system.js'))
  system('node', script) or raise 'Could not download the ios_system frameworks (scripts/fetch-ios-system.js)'
end

Pod::Spec.new do |s|
  s.name           = 'BayitShell'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = package['license']
  s.author         = package['author']
  s.homepage       = package['homepage']
  s.platform       = :ios, '16.4'
  s.swift_version  = '5.4'
  s.source         = { git: 'https://github.com/rdiol12/SalaryApp.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "*.{h,m,swift}"
  s.vendored_frameworks = %w[ios_system awk files shell tar text].map { |n| "Frameworks/#{n}.xcframework" }
  s.resources = ['Resources/commandDictionary.plist', 'Resources/ios_system-LICENSE.txt']
end
