require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'BayitIPA'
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

  # test/IPATest.c is not part of the app's code: CI builds it into a
  # separate file (BayitIPATest.bin) that the check signs and loads.
  s.source_files = "*.{h,m,swift}"
  s.frameworks = 'Security', 'UIKit'
  s.libraries = 'z'
  s.resources = ['Resources/AppleWWDRCAG3.cer']
end
